import React, { useState, useEffect } from 'react';
import { Save, Trash2, AlertTriangle } from 'lucide-react';
import Modal from '../common/Modal';
import { useSmartHome } from '../../context/SmartHomeContext';

const EditApplianceModal = ({ isOpen, appliance, onClose }) => {
  const { updateAppliance, deleteAppliance, devices, rooms } = useSmartHome();

  const [name, setName] = useState('');
  const [room, setRoom] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [energyRating, setEnergyRating] = useState(40);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (appliance) {
      setName(appliance.name || '');
      setRoom(appliance.room || 'Living Room');
      setDeviceId(appliance.deviceId || 'esp32-node-01');
      setEnergyRating(appliance.energyRating || 40);
      setConfirmDelete(false);
    }
  }, [appliance]);

  if (!appliance) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    await updateAppliance(appliance.id, {
      name: name.trim(),
      room,
      deviceId,
      energyRating: Number(energyRating)
    });
    setLoading(false);
  };

  const handleDelete = async () => {
    setLoading(true);
    await deleteAppliance(appliance.id);
    setLoading(false);
    onClose();
  };

  const availableRooms = rooms.filter((r) => r !== 'All');

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Configure ${appliance.name}`}>
      {!confirmDelete ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Appliance Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                Room Location
              </label>
              <select
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                {availableRooms.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                ESP32 Gateway Node
              </label>
              <select
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.espIdentifier})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Power Consumption (Watts)
            </label>
            <input
              type="number"
              min="1"
              max="5000"
              value={energyRating}
              onChange={(e) => setEnergyRating(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Remove Appliance</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold shadow-glow-cyan"
              >
                <Save className="w-4 h-4" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        /* Delete Confirmation Dialog */
        <div className="text-center space-y-4 py-2">
          <div className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/40 mx-auto flex items-center justify-center text-rose-400">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-base font-bold text-white">Delete {appliance.name}?</h4>
            <p className="text-xs text-slate-300 max-w-xs mx-auto mt-1">
              This will unbind the appliance and clear its MQTT topics. This action cannot be undone.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => setConfirmDelete(false)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              onClick={handleDelete}
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md"
            >
              {loading ? 'Deleting...' : 'Confirm Remove'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default EditApplianceModal;
