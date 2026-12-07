import React, { useState } from 'react';
import {
  Refrigerator,
  Thermometer,
  ShieldCheck,
  AlertTriangle,
  Activity,
  ChevronDown,
  ChevronUp,
  MoreVertical
} from 'lucide-react';
import Toggle from '../common/Toggle';
import StatusBadge from '../common/StatusBadge';
import { useSmartHome } from '../../context/SmartHomeContext';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';

const RefrigeratorCard = ({ appliance }) => {
  const { control, setEditingAppliance, pendingCommands } = useSmartHome();
  const [showHistory, setShowHistory] = useState(false);

  const state = appliance.reportedState || {};
  const isPending = !!pendingCommands[appliance.id];
  const isOn = !!state.power;
  const fridgeTemp = state.fridgeTemp !== undefined ? state.fridgeTemp : 3.5;
  const freezerTemp = state.freezerTemp !== undefined ? state.freezerTemp : -18.0;
  const targetFridge = state.targetFridgeTemp || 4.0;
  const coolingMode = state.coolingMode || 'optimal';
  const doorOpen = !!state.doorOpen;

  const handleToggle = (checked) => {
    control(appliance.id, { power: checked });
  };

  const handleCoolingMode = (mode) => {
    control(appliance.id, { coolingMode: mode });
  };

  // Mini mock sparkline history data
  const miniHistory = [
    { time: '12:00', temp: 3.8 },
    { time: '14:00', temp: 3.5 },
    { time: '16:00', temp: 4.1 },
    { time: '18:00', temp: 3.6 },
    { time: '20:00', temp: 3.4 },
    { time: '22:00', temp: fridgeTemp }
  ];

  return (
    <div
      className={`glass-card rounded-2xl p-5 relative overflow-hidden transition-all duration-300 border ${
        isOn ? 'border-blue-500/40' : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
              isOn
                ? 'bg-gradient-to-tr from-blue-500 to-cyan-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            <Refrigerator className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-100 text-base leading-snug">{appliance.name}</h3>
            <p className="text-xs text-slate-400">{appliance.room}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isPending ? (
            <StatusBadge status="pending" ping />
          ) : (
            <StatusBadge status={isOn ? 'active' : 'idle'} />
          )}

          <button
            onClick={() => setEditingAppliance(appliance)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Dual Zone Temperature Sensors */}
      <div className="space-y-4 pt-1 relative z-10">
        <div className="flex items-center justify-between pb-1">
          <span className="text-xs font-medium text-slate-400">Monitoring System</span>
          <Toggle
            id={`toggle-${appliance.id}`}
            checked={isOn}
            onChange={handleToggle}
            disabled={isPending}
          />
        </div>

        {/* Dual Zone Readings */}
        <div className="grid grid-cols-2 gap-3">
          {/* Fridge Zone */}
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Thermometer className="w-3.5 h-3.5 text-cyan-400" />
              Fridge Zone
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-bold text-white tabular-nums">
                {isOn ? fridgeTemp : '--'}
              </span>
              <span className="text-xs font-medium text-cyan-400">°C</span>
            </div>
            <span className="text-[10px] text-slate-400">Target: {targetFridge}°C</span>
          </div>

          {/* Freezer Zone */}
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Thermometer className="w-3.5 h-3.5 text-blue-400" />
              Freezer Zone
            </span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-2xl font-bold text-white tabular-nums">
                {isOn ? freezerTemp : '--'}
              </span>
              <span className="text-xs font-medium text-blue-400">°C</span>
            </div>
            <span className="text-[10px] text-slate-400">Target: -18°C</span>
          </div>
        </div>

        {/* Door Alert Warning if open */}
        {doorOpen && (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 animate-bounce" />
            <span>Door Sensor Alert: Refrigerator door is ajar!</span>
          </div>
        )}

        {/* Cooling Modes */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-400">Cooling Profile</span>
          <div className="grid grid-cols-3 gap-2">
            {['optimal', 'eco', 'supercool'].map((m) => {
              const isSelected = isOn && coolingMode === m;
              return (
                <button
                  key={m}
                  disabled={!isOn || isPending}
                  onClick={() => handleCoolingMode(m)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium capitalize border transition-all ${
                    isSelected
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40 font-semibold'
                      : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200'
                  } ${!isOn ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  {m === 'supercool' ? 'Super Cool' : m}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mini Temperature History Collapsible */}
        <div className="pt-2 border-t border-slate-800">
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between text-xs text-slate-400 hover:text-slate-200 py-1"
          >
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              Temperature Trend (Last 24h)
            </span>
            {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showHistory && (
            <div className="h-28 mt-2 pt-2 bg-slate-950/60 rounded-xl p-2 border border-slate-800">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={miniHistory}>
                  <defs>
                    <linearGradient id="fridgeGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="time" stroke="#475569" fontSize={10} tickLine={false} />
                  <YAxis domain={[2, 6]} stroke="#475569" fontSize={10} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111827',
                      borderColor: '#374151',
                      borderRadius: '8px',
                      fontSize: '11px'
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="temp"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#fridgeGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Safety Notice per prompt requirements */}
      <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1 text-emerald-400/90">
          <ShieldCheck className="w-3.5 h-3.5" />
          Compressor Protected
        </span>
        <span>Sensor: DS18B20</span>
      </div>
    </div>
  );
};

export default RefrigeratorCard;
