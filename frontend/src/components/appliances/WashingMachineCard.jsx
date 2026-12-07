import React from 'react';
import {
  Waves,
  Play,
  Pause,
  Square,
  Clock,
  RotateCw,
  ShieldCheck,
  CheckCircle2,
  MoreVertical
} from 'lucide-react';
import Toggle from '../common/Toggle';
import StatusBadge from '../common/StatusBadge';
import { useSmartHome } from '../../context/SmartHomeContext';

const WashingMachineCard = ({ appliance }) => {
  const { control, setEditingAppliance, pendingCommands } = useSmartHome();

  const state = appliance.reportedState || {};
  const isPending = !!pendingCommands[appliance.id];
  const isOn = !!state.power;
  const status = state.status || 'idle'; // idle, running, paused, completed
  const program = state.program || 'Cotton Eco';
  const spinSpeed = state.spinSpeed || 1200;
  const progress = state.progress !== undefined ? state.progress : 0;
  const remainingMinutes = state.remainingMinutes !== undefined ? state.remainingMinutes : 0;
  const cycleStage = state.cycleStage || 'Ready to start';

  const handleToggle = (checked) => {
    control(appliance.id, {
      power: checked,
      status: checked ? (status === 'idle' || status === 'completed' ? 'running' : status) : 'idle'
    });
  };

  const handleProgramSelect = (prog) => {
    control(appliance.id, { program: prog });
  };

  const handleSpinSelect = (rpm) => {
    control(appliance.id, { spinSpeed: rpm });
  };

  const handleCycleAction = (action) => {
    if (action === 'start') {
      control(appliance.id, {
        power: true,
        status: 'running',
        progress: progress === 100 ? 0 : progress,
        remainingMinutes: remainingMinutes === 0 ? 35 : remainingMinutes,
        cycleStage: 'Washing Cycle'
      });
    } else if (action === 'pause') {
      control(appliance.id, { status: 'paused' });
    } else if (action === 'stop') {
      control(appliance.id, {
        status: 'idle',
        progress: 0,
        remainingMinutes: 0,
        cycleStage: 'Cycle Cancelled'
      });
    }
  };

  const programs = ['Cotton Eco', 'Quick 30', 'Delicates', 'Spin & Drain'];
  const spinSpeeds = [800, 1000, 1200, 1400];

  return (
    <div
      className={`glass-card rounded-2xl p-5 relative overflow-hidden transition-all duration-300 border ${
        status === 'running'
          ? 'border-cyan-500/40 shadow-glow-cyan/20'
          : isOn
          ? 'border-slate-700/80'
          : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      {/* Background ripple aura when running */}
      {status === 'running' && (
        <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none animate-pulse" />
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
              status === 'running'
                ? 'bg-gradient-to-tr from-cyan-500 to-blue-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            <Waves className={`w-6 h-6 ${status === 'running' ? 'animate-bounce' : ''}`} />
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
            <StatusBadge
              status={
                status === 'running'
                  ? 'running'
                  : status === 'completed'
                  ? 'online'
                  : isOn
                  ? 'active'
                  : 'idle'
              }
            />
          )}

          <button
            onClick={() => setEditingAppliance(appliance)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cycle Progress & Timers */}
      <div className="space-y-4 pt-1 relative z-10">
        <div className="flex items-center justify-between pb-1">
          <span className="text-xs font-medium text-slate-400">Machine Power</span>
          <Toggle
            id={`toggle-${appliance.id}`}
            checked={isOn}
            onChange={handleToggle}
            disabled={isPending}
          />
        </div>

        {/* Live Cycle Stage & Progress Bar */}
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300 truncate max-w-[180px]">
              {status === 'completed' ? (
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Wash Completed
                </span>
              ) : (
                cycleStage
              )}
            </span>
            <span className="text-xs font-semibold text-cyan-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {status === 'running' || status === 'paused' ? `${remainingMinutes}m left` : '--'}
            </span>
          </div>

          {/* Progress track */}
          <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-cyan-500 to-blue-500 h-2.5 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${isOn ? progress : 0}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Program: {program}</span>
            <span>{progress}%</span>
          </div>
        </div>

        {/* Action Controls: Start / Pause / Stop */}
        <div className="flex items-center gap-2">
          {status !== 'running' ? (
            <button
              onClick={() => handleCycleAction('start')}
              disabled={!isOn || isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-all shadow-glow-cyan/50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{status === 'paused' ? 'Resume Cycle' : 'Start Wash'}</span>
            </button>
          ) : (
            <button
              onClick={() => handleCycleAction('pause')}
              disabled={!isOn || isPending}
              className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Pause className="w-4 h-4 fill-current" />
              <span>Pause</span>
            </button>
          )}

          <button
            onClick={() => handleCycleAction('stop')}
            disabled={!isOn || isPending || status === 'idle'}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-950/40 text-slate-300 hover:text-rose-400 border border-slate-700 hover:border-rose-700/50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            title="Cancel Cycle"
          >
            <Square className="w-4 h-4" />
          </button>
        </div>

        {/* Wash Program Selector */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-400">Wash Programs</span>
          <div className="grid grid-cols-2 gap-1.5">
            {programs.map((p) => {
              const isSelected = program === p;
              return (
                <button
                  key={p}
                  disabled={!isOn || isPending || status === 'running'}
                  onClick={() => handleProgramSelect(p)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-left truncate ${
                    isSelected
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200'
                  } ${!isOn || status === 'running' ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>

        {/* Spin Speed Selector */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-400 flex items-center gap-1">
            <RotateCw className="w-3 h-3 text-cyan-400" /> Spin RPM
          </span>
          <div className="grid grid-cols-4 gap-1.5">
            {spinSpeeds.map((rpm) => {
              const isSelected = spinSpeed === rpm;
              return (
                <button
                  key={rpm}
                  disabled={!isOn || isPending || status === 'running'}
                  onClick={() => handleSpinSelect(rpm)}
                  className={`py-1 px-1.5 rounded-lg text-xs font-medium border transition-all text-center ${
                    isSelected
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                      : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200'
                  } ${!isOn || status === 'running' ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {rpm}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Hardware Protection Footer */}
      <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1 text-emerald-400/90">
          <ShieldCheck className="w-3.5 h-3.5" />
          Smart Optocoupler Isolation
        </span>
        <span>Rating: 850W</span>
      </div>
    </div>
  );
};

export default WashingMachineCard;
