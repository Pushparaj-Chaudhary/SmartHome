import React, { useState } from 'react';
import {
  Lightbulb,
  Fan,
  Snowflake,
  Refrigerator,
  Waves,
  Tv,
  Cpu,
  Save,
  Check
} from 'lucide-react';
import Modal from '../common/Modal';
import { useSmartHome } from '../../context/SmartHomeContext';

const AddApplianceModal = ({ isOpen, onClose }) => {
  const { addAppliance, devices, rooms } = useSmartHome();

  const [formData, setFormData] = useState({
    name: '',
    type: 'light',
    room: 'Living Room',
    customRoom: '',
    deviceId: devices[0]?.id || 'esp32-node-01',
    energyRating: 40,
    dimmable: true,
    rgbSupport: true,
    irControl: true
  });

  const [loading, setLoading] = useState(false);

  const types = [
    { id: 'light', name: 'Smart Light', icon: Lightbulb, defaultWatts: 25 },
    { id: 'fan', name: 'Smart Fan', icon: Fan, defaultWatts: 60 },
    { id: 'ac', name: 'Climate AC', icon: Snowflake, defaultWatts: 1200 },
    { id: 'refrigerator', name: 'Refrigerator', icon: Refrigerator, defaultWatts: 180 },
    { id: 'washing_machine', name: 'Washing Machine', icon: Waves, defaultWatts: 850 },
    { id: 'tv', name: 'Smart TV', icon: Tv, defaultWatts: 110 }
  ];

  const handleTypeSelect = (typeId) => {
    const selected = types.find((t) => t.id === typeId);
    setFormData((prev) => ({
      ...prev,
      type: typeId,
      energyRating: selected?.defaultWatts || 50
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    setLoading(true);
    const finalRoom =
      formData.room === 'New Room' ? formData.customRoom.trim() || 'Living Room' : formData.room;

    const payload = {
      name: formData.name.trim(),
      type: formData.type,
      room: finalRoom,
      deviceId: formData.deviceId,
      energyRating: Number(formData.energyRating),
      features: {
        dimmable: formData.dimmable,
        rgbSupport: formData.rgbSupport,
        irControl: formData.type === 'ac' || formData.type === 'tv' ? true : formData.irControl
      }
    };

    const result = await addAppliance(payload);
    setLoading(false);
    if (result.success) {
      // Reset form
      setFormData({
        name: '',
        type: 'light',
        room: 'Living Room',
        customRoom: '',
        deviceId: devices[0]?.id || 'esp32-node-01',
        energyRating: 40,
        dimmable: true,
        rgbSupport: true,
        irControl: true
      });
    }
  };

  const previewTopic = `smarthome/${formData.deviceId}/${formData.type}/{id}/command`;

  const availableRooms = rooms.filter((r) => r !== 'All');

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add New Smart Appliance" maxWidth="max-w-2xl">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Step 1: Appliance Type Selection */}
        <div>
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider block mb-2">
            1. Select Appliance Type
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {types.map((t) => {
              const Icon = t.icon;
              const isSelected = formData.type === t.id;
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => handleTypeSelect(t.id)}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                    isSelected
                      ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/10 border-cyan-500 text-cyan-300 shadow-sm'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="text-xs font-medium">{t.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Appliance Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Appliance Name
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Master Bedroom Chandelier"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">Room Location</label>
            <select
              value={formData.room}
              onChange={(e) => setFormData({ ...formData, room: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              {availableRooms.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value="New Room">+ Add New Room</option>
            </select>
          </div>
        </div>

        {formData.room === 'New Room' && (
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">New Room Name</label>
            <input
              type="text"
              required
              value={formData.customRoom}
              onChange={(e) => setFormData({ ...formData, customRoom: e.target.value })}
              placeholder="e.g. Home Theater / Study"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>
        )}

        {/* Step 3: Hardware ESP32 Gateway Assignment */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Assign to ESP32 Gateway
            </label>
            <select
              value={formData.deviceId}
              onChange={(e) => setFormData({ ...formData, deviceId: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.espIdentifier})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">
              Power Consumption Rating (Watts)
            </label>
            <input
              type="number"
              min="1"
              max="5000"
              value={formData.energyRating}
              onChange={(e) => setFormData({ ...formData, energyRating: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* MQTT Topic Template Preview */}
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 font-mono text-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span>MQTT Command Template:</span>
            <span className="text-emerald-400 text-[10px]">Auto-Provisioned</span>
          </div>
          <p className="text-cyan-400 truncate">{previewTopic}</p>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !formData.name.trim()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 text-xs font-bold shadow-glow-cyan transition-all disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? 'Adding...' : 'Save Appliance to Dashboard'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default AddApplianceModal;
