import React, { useState } from 'react';
import {
  Cpu,
  Plus,
  Search,
  Edit2,
  Trash2,
  Power,
  ExternalLink,
  Sliders,
  CheckCircle2,
  Radio
} from 'lucide-react';
import { useSmartHome } from '../context/SmartHomeContext';
import StatusBadge from '../components/common/StatusBadge';
import Toggle from '../components/common/Toggle';

const AppliancesPage = () => {
  const {
    appliances,
    control,
    setIsAddModalOpen,
    setEditingAppliance,
    setActiveRemoteAppliance,
    deleteAppliance
  } = useSmartHome();

  const [search, setSearch] = useState('');

  const filtered = appliances.filter((a) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      a.name.toLowerCase().includes(q) ||
      a.room.toLowerCase().includes(q) ||
      a.type.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[13px] uppercase font-bold tracking-widest text-[#52607A]">
            Hardware Inventory · Network Nodes
          </span>
          <h1 className="text-[28px] sm:text-[34px] font-bold text-[#14213D] tracking-tight leading-none mt-1">
            Connected Appliances
          </h1>
          <p className="text-sm text-[#52607A] mt-1.5 font-medium">
            Comprehensive hardware inventory, topic mapping, and state parameters.
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#243B6B] hover:bg-[#1a2d52] text-white font-bold text-xs shadow-sm hover:shadow transition-all active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Appliance</span>
        </button>
      </header>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A96AB]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by appliance name, room, or protocol..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#D5DDEA] text-sm text-[#14213D] placeholder-[#8A96AB] focus:outline-none focus:border-[#243B6B] focus:ring-2 focus:ring-[#243B6B]/15 transition-all"
        />
      </div>

      {/* Appliances Table */}
      <div className="bg-white rounded-[22px] border border-[#D5DDEA] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-[#14213D]">
            <thead className="bg-[#E2E9F5]/70 text-xs text-[#52607A] uppercase tracking-wider border-b border-[#D5DDEA] font-bold">
              <tr>
                <th className="py-3.5 px-4 font-bold">Appliance</th>
                <th className="py-3.5 px-4 font-bold">Type</th>
                <th className="py-3.5 px-4 font-bold">Room</th>
                <th className="py-3.5 px-4 font-bold">ESP32 Node</th>
                <th className="py-3.5 px-4 font-bold">Status / Power</th>
                <th className="py-3.5 px-4 font-bold">Energy Rating</th>
                <th className="py-3.5 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5DDEA]/60 font-sans">
              {filtered.map((app) => {
                const isOn = !!app.reportedState?.power;
                const isIR = app.type === 'ac' || app.type === 'tv';

                return (
                  <tr key={app.id} className="hover:bg-[#E2E9F5]/30 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#14213D]">{app.name}</div>
                      <div className="text-[11px] text-[#52607A] font-mono truncate max-w-[180px]">
                        {app.id}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-[#E2E9F5] border border-[#D5DDEA] text-[#14213D] font-bold">
                        {app.type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold text-[#52607A]">{app.room}</td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-mono text-[#137C77] font-bold">{app.deviceId || 'ESP32_01'}</div>
                      {app.hardware && (
                        <div className="text-[11px] text-[#52607A] mt-0.5 space-y-0.5 font-medium">
                          <div>Pin: <span className="font-mono font-bold text-[#14213D]">{app.hardware.outputPin}</span></div>
                          {app.hardware.buttonPin && (
                            <div>Btn: <span className="font-mono font-bold text-[#137C77]">{app.hardware.buttonPin}</span></div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <Toggle
                          size="sm"
                          id={`tbl-toggle-${app.id}`}
                          checked={isOn}
                          onChange={(checked) => control(app.id, { power: checked })}
                        />
                        <StatusBadge status={isOn ? 'active' : 'idle'} size="sm" />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs tabular-nums text-[#52607A] font-bold">
                      {app.energyRating || 40} W
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {isIR && (
                          <button
                            onClick={() => setActiveRemoteAppliance(app)}
                            className="p-2 rounded-xl bg-[#137C77]/10 text-[#137C77] hover:bg-[#137C77]/20 border border-[#137C77]/25 transition-colors"
                            title="Open Virtual Remote"
                          >
                            <Radio className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => setEditingAppliance(app)}
                          className="p-2 rounded-xl bg-white text-[#52607A] hover:text-[#14213D] hover:bg-[#E2E9F5] border border-[#D5DDEA] transition-colors shadow-sm"
                          title="Configure Appliance"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => deleteAppliance(app.id)}
                          className="p-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 transition-colors shadow-sm"
                          title="Remove Appliance"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AppliancesPage;
