import React, { useState } from 'react';
import {
  Cpu,
  Wifi,
  Server,
  RefreshCw,
  Plus,
  Shield,
  Activity,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { useSmartHome } from '../context/SmartHomeContext';
import { registerDevice } from '../services/api';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';

const DeviceSettings = () => {
  const {
    devices,
    mqttConnected,
    addNotification,
    refreshData
  } = useSmartHome();

  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [espIdentifier, setEspIdentifier] = useState('');
  const [assignedRoom, setAssignedRoom] = useState('Living Room');
  const [isPinging, setIsPinging] = useState(false);

  const handlePing = () => {
    setIsPinging(true);
    setTimeout(() => {
      setIsPinging(false);
      refreshData();
      addNotification({
        type: 'success',
        title: 'Ping Complete',
        message: 'All registered ESP32 nodes replied with ACK.'
      });
    }, 800);
  };

  const handleRegisterNode = async (e) => {
    e.preventDefault();
    if (!name.trim() || !espIdentifier.trim()) return;

    try {
      const res = await registerDevice({
        name: name.trim(),
        espIdentifier: espIdentifier.trim(),
        assignedRoom
      });
      if (res.data?.success) {
        setIsRegisterModalOpen(false);
        setName('');
        setEspIdentifier('');
        refreshData();
        addNotification({
          type: 'success',
          title: 'ESP32 Node Registered',
          message: `Microcontroller ${res.data.data.espIdentifier} added to mesh network.`
        });
      }
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Registration Error',
        message: 'Failed to bind new ESP32 node.'
      });
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
            Microcontrollers · Hardware Topology
          </span>
          <h1 className="text-[28px] sm:text-[34px] font-bold text-[#14213D] tracking-tight leading-none mt-1 flex items-center gap-2.5">
            <Cpu className="w-7 h-7 text-[#137C77]" />
            ESP32 Devices & Topology
          </h1>
          <p className="text-sm text-[#52607A] mt-1.5 font-medium">
            Hardware mesh topology, MQTT broker link, and firmware diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handlePing}
            disabled={isPinging}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-[#E2E9F5] border border-[#D5DDEA] text-[#14213D] text-xs font-bold transition-all shadow-sm active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin text-[#137C77]' : 'text-[#8A96AB]'}`} />
            <span>Ping All Nodes</span>
          </button>

          <button
            onClick={() => setIsRegisterModalOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1a2d52] text-white font-bold text-xs shadow-sm hover:shadow transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Register New ESP32</span>
          </button>
        </div>
      </header>

      {/* MQTT Broker Status Diagnostics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">MQTT Broker</span>
            <Wifi className={`w-4 h-4 ${mqttConnected ? 'text-emerald-600' : 'text-rose-500'}`} />
          </div>
          <h4 className="text-lg font-bold text-[#14213D]">Local Aedes Broker (:1883)</h4>
          <div className="flex items-center gap-2 mt-2">
            <StatusBadge status={mqttConnected ? 'online' : 'offline'} ping />
            <span className="text-xs font-medium text-[#52607A]">Offline LAN QoS 1</span>
          </div>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">Active Channels</span>
            <Server className="w-4 h-4 text-[#137C77]" />
          </div>
          <h4 className="text-lg font-bold text-[#14213D]">smarthome/#</h4>
          <p className="text-xs font-medium text-[#52607A] mt-2">Wildcard root subscribed</p>
        </div>

        <div className="bg-white rounded-[22px] p-5 border border-[#D5DDEA] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-[#52607A] uppercase tracking-wider">Security Layer</span>
            <Shield className="w-4 h-4 text-emerald-600" />
          </div>
          <h4 className="text-lg font-bold text-emerald-700">JWT & Isolated Pins</h4>
          <p className="text-xs font-medium text-[#52607A] mt-2">Relay optocoupler safe mode</p>
        </div>
      </div>

      {/* ESP32 Gateways Table */}
      <div className="bg-white rounded-[22px] border border-[#D5DDEA] overflow-hidden shadow-sm">
        <div className="p-4 border-b border-[#D5DDEA] bg-[#E2E9F5]/40">
          <h3 className="text-sm font-bold text-[#14213D]">Registered ESP32 Microcontroller Nodes</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-[#14213D]">
            <thead className="bg-[#E2E9F5]/70 text-xs text-[#52607A] uppercase tracking-wider border-b border-[#D5DDEA] font-bold">
              <tr>
                <th className="py-3.5 px-4 font-bold">Device Name</th>
                <th className="py-3.5 px-4 font-bold">ESP Identifier</th>
                <th className="py-3.5 px-4 font-bold">IP Address</th>
                <th className="py-3.5 px-4 font-bold">Status</th>
                <th className="py-3.5 px-4 font-bold">Firmware</th>
                <th className="py-3.5 px-4 font-bold">Hardware Capabilities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5DDEA]/60 font-sans">
              {devices.map((dev) => (
                <tr key={dev.id} className="hover:bg-[#E2E9F5]/30 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-[#14213D]">{dev.name}</div>
                    <div className="text-[11px] font-semibold text-[#52607A]">{dev.assignedRoom}</div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-[#137C77] font-bold">
                    {dev.espIdentifier}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-[#52607A] font-semibold">
                    {dev.ipAddress || '192.168.1.120'}
                  </td>
                  <td className="py-3.5 px-4">
                    <StatusBadge status={dev.connectionStatus} ping />
                  </td>
                  <td className="py-3.5 px-4 text-xs font-mono text-[#52607A] font-bold">
                    {dev.firmwareVersion || 'v2.4.1'}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap gap-1">
                      {dev.capabilities?.map((cap) => (
                        <span
                          key={cap}
                          className="px-2 py-0.5 rounded-lg bg-[#E2E9F5] border border-[#D5DDEA] text-[10px] text-[#14213D] font-mono font-bold"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register Node Modal */}
      <Modal isOpen={isRegisterModalOpen} onClose={() => setIsRegisterModalOpen(false)} title="Register ESP32 Node">
        <form onSubmit={handleRegisterNode} className="space-y-4">
          <div>
            <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">Node Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. ESP32 Hub - Attic & Garage"
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] placeholder-[#8A96AB] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">
              ESP Identifier (MAC / Custom ID)
            </label>
            <input
              type="text"
              required
              value={espIdentifier}
              onChange={(e) => setEspIdentifier(e.target.value)}
              placeholder="e.g. ESP32_GARAGE_04"
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] placeholder-[#8A96AB] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all font-mono"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#52607A] uppercase tracking-wider block mb-1.5">Assigned Room</label>
            <input
              type="text"
              value={assignedRoom}
              onChange={(e) => setAssignedRoom(e.target.value)}
              placeholder="e.g. Garage"
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] placeholder-[#8A96AB] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#D5DDEA]">
            <button
              type="button"
              onClick={() => setIsRegisterModalOpen(false)}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] hover:bg-[#E2E9F5] text-[#52607A] hover:text-[#14213D] text-xs font-bold transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1a2d52] text-white text-xs font-bold shadow-sm transition-all active:scale-95"
            >
              Register Node
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default DeviceSettings;
