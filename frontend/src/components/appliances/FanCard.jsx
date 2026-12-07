import React from 'react';
import { Fan, Wind, MoreVertical } from 'lucide-react';
import Toggle from '../common/Toggle';
import Slider from '../common/Slider';
import StatusBadge from '../common/StatusBadge';
import { useSmartHome } from '../../context/SmartHomeContext';

const FanCard = ({ appliance }) => {
  const { control, setEditingAppliance, pendingCommands } = useSmartHome();

  const state = appliance.reportedState || {};
  const isPending = !!pendingCommands[appliance.id];
  const isOn = !!state.power;
  const speed = state.speed !== undefined ? state.speed : 60;
  const preset = state.preset || (speed <= 33 ? 'Low' : speed <= 66 ? 'Medium' : 'High');

  // Hardware PWM mapping: 60 to 255 (verified TB6612FNG test configuration)
  const pwmValue = isOn && speed > 0 ? Math.round(60 + (speed * (255 - 60)) / 100) : 0;

  const handleToggle = (checked) => {
    control(appliance.id, { power: checked });
  };

  const handleSpeedChange = (val) => {
    control(appliance.id, { speed: Math.max(1, val), power: true });
  };

  const handlePresetSelect = (presetName) => {
    const speeds = { Low: 30, Medium: 65, High: 100 };
    control(appliance.id, {
      preset: presetName,
      speed: speeds[presetName],
      power: true
    });
  };

  // Dynamic animation speed based on fan percentage
  // 100% -> 0.4s per turn, 30% -> 1.4s per turn
  const spinDuration = isOn && speed > 0 ? `${(1.6 - (speed / 100) * 1.2).toFixed(2)}s` : '0s';

  return (
    <div
      className={`glass-card rounded-2xl p-5 relative overflow-hidden transition-all duration-300 border ${
        isOn
          ? 'border-emerald-500/40 shadow-glow-emerald/20'
          : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      {/* Background airflow aura when ON */}
      {isOn && (
        <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
              isOn
                ? 'bg-gradient-to-tr from-emerald-500 to-teal-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            <Fan
              className="w-6 h-6 transition-all"
              style={
                isOn && speed > 0
                  ? {
                      animation: `spin ${spinDuration} linear infinite`
                    }
                  : {}
              }
            />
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

      {/* Primary Toggle & Speed Controls */}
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

        {/* Speed Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-emerald-400" />
              PWM Speed & Duty
            </span>
            <div className="flex items-center gap-2">
              {isOn && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-emerald-400 border border-slate-700">
                  PWM {pwmValue}/255
                </span>
              )}
              <span className="text-xs font-semibold text-slate-200">{isOn ? `${speed}%` : 'OFF'}</span>
            </div>
          </div>

          <Slider
            id={`slider-${appliance.id}`}
            value={isOn ? speed : 0}
            min={1}
            max={100}
            onChange={handleSpeedChange}
            disabled={!isOn}
            accentColor="emerald"
          />

          {/* Speed Presets: Low, Medium, High */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            {['Low', 'Medium', 'High'].map((p) => {
              const isSelected = isOn && preset === p;
              return (
                <button
                  key={p}
                  disabled={!isOn || isPending}
                  onClick={() => handlePresetSelect(p)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all ${
                    isSelected
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm'
                      : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200 hover:bg-slate-800'
                  } ${!isOn ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Info */}
      <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
        <span>Current Draw: {isOn ? `${Math.round((speed / 100) * 60)}W` : '0W'}</span>
        <span>TB6612FNG (PWMA: 4, AIN1: 2, AIN2: 16)</span>
      </div>
    </div>
  );
};

export default FanCard;
