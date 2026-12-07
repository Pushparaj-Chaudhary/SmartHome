import React from 'react';
import {
  Thermometer,
  Snowflake,
  Flame,
  Wind,
  RotateCw,
  Plus,
  Minus,
  Radio,
  Sliders,
  MoreVertical
} from 'lucide-react';
import Toggle from '../common/Toggle';
import StatusBadge from '../common/StatusBadge';
import { useSmartHome } from '../../context/SmartHomeContext';

const ACCard = ({ appliance }) => {
  const {
    control,
    setEditingAppliance,
    setActiveRemoteAppliance,
    pendingCommands,
    roomClimate,
    climateGuard
  } = useSmartHome();

  const state = appliance.reportedState || {};
  const isPending = !!pendingCommands[appliance.id];
  const isOn = !!state.power;
  const currentTemp = state.temperature || 24;
  const targetTemp = state.targetTemperature || currentTemp;
  const mode = state.mode || 'cool';
  const fanSpeed = state.fanSpeed || 'auto';
  const isSwing = !!state.swing;

  const handleToggle = (checked) => {
    control(appliance.id, { power: checked });
  };

  const handleTempAdjust = (delta) => {
    const newTemp = Math.min(30, Math.max(16, targetTemp + delta));
    control(appliance.id, {
      temperature: newTemp,
      targetTemperature: newTemp,
      power: true
    });
  };

  const handleModeChange = (newMode) => {
    control(appliance.id, { mode: newMode, power: true });
  };

  const modes = [
    { id: 'cool', name: 'Cool', icon: Snowflake, color: 'text-cyan-400' },
    { id: 'heat', name: 'Heat', icon: Flame, color: 'text-amber-400' },
    { id: 'fan', name: 'Fan', icon: Wind, color: 'text-emerald-400' },
    { id: 'auto', name: 'Auto', icon: RotateCw, color: 'text-purple-400' }
  ];

  return (
    <div
      className={`glass-card rounded-2xl p-5 relative overflow-hidden transition-all duration-300 border ${
        isOn
          ? 'border-cyan-500/40 shadow-glow-cyan/20'
          : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      {/* Background glow when ON */}
      {isOn && (
        <div
          className={`absolute -top-12 -right-12 w-40 h-40 rounded-full blur-3xl pointer-events-none opacity-20 ${
            mode === 'heat' ? 'bg-amber-500' : 'bg-cyan-500'
          }`}
        />
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
              isOn
                ? 'bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            <Snowflake className={`w-6 h-6 ${isOn ? 'animate-pulse' : ''}`} />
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
            <StatusBadge status={isOn ? (state.status === 'sent' || state.irTransmitted ? 'sent' : 'active') : 'idle'} />
          )}

          <button
            onClick={() => setEditingAppliance(appliance)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Power Toggle & Temperature Centerpiece */}
      <div className="space-y-4 pt-1 relative z-10">
        <div className="flex items-center justify-between pb-1">
          <span className="text-xs font-medium text-slate-400">Power State</span>
          <Toggle
            id={`toggle-${appliance.id}`}
            checked={isOn}
            onChange={handleToggle}
            disabled={isPending}
          />
        </div>

        {/* Digital AC Temperature Display */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Set {isOn ? targetTemp : '--'}°C (sent by IR)</p>
              {climateGuard?.isEnabled && (
                <span className="flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  Auto Guard
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-3xl font-extrabold text-white tracking-tight">
                {isOn ? targetTemp : '--'}
              </span>
              <span className="text-lg font-bold text-cyan-400">°C</span>
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
              <Thermometer className="w-3.5 h-3.5 text-cyan-400" />
              <span>Room temperature: <strong className="text-slate-200">{roomClimate?.temperature !== undefined && roomClimate?.temperature !== null ? `${roomClimate.temperature.toFixed(1)}°C` : 'No sensor data'}</strong> (DHT22)</span>
            </div>
          </div>

          {/* Up & Down Temperature Buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleTempAdjust(-1)}
              disabled={!isOn || isPending || targetTemp <= 16}
              className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center border border-slate-700 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleTempAdjust(1)}
              disabled={!isOn || isPending || targetTemp >= 30}
              className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center border border-slate-700 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-400">Mode</span>
          <div className="grid grid-cols-4 gap-1.5">
            {modes.map((m) => {
              const Icon = m.icon;
              const isSelected = isOn && mode === m.id;
              return (
                <button
                  key={m.id}
                  disabled={!isOn || isPending}
                  onClick={() => handleModeChange(m.id)}
                  className={`flex flex-col items-center justify-center py-2 rounded-lg border text-xs transition-all ${
                    isSelected
                      ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-semibold shadow-sm'
                      : 'bg-slate-800/60 border-slate-700/60 text-slate-400 hover:text-slate-200'
                  } ${!isOn ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  <Icon className={`w-3.5 h-3.5 mb-1 ${isSelected ? m.color : ''}`} />
                  <span className="text-[11px]">{m.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* IR Remote Learning & Virtual Remote Launcher */}
        <button
          onClick={() => setActiveRemoteAppliance(appliance)}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-slate-800 to-slate-800/90 hover:from-cyan-950/40 hover:to-blue-950/40 border border-slate-700 hover:border-cyan-500/50 text-slate-200 hover:text-cyan-300 text-xs font-semibold transition-all group"
        >
          <Radio className="w-4 h-4 text-cyan-400 group-hover:scale-110 transition-transform" />
          <span>Open Virtual AC Remote & IR Learning</span>
        </button>
      </div>

      {/* Footer Info */}
      <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
        <span>Load: {isOn ? '1.2 kW' : 'Idle'}</span>
        <span>IR Protocol: NEC / State Frame</span>
      </div>
    </div>
  );
};

export default ACCard;
