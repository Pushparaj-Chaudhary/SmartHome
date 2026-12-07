import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Tv,
  Volume2,
  VolumeX,
  Volume1,
  Plus,
  Minus,
  Radio,
  ExternalLink,
  MoreVertical
} from 'lucide-react';
import Toggle from '../common/Toggle';
import Slider from '../common/Slider';
import StatusBadge from '../common/StatusBadge';
import { useSmartHome } from '../../context/SmartHomeContext';

const TVCard = ({ appliance }) => {
  const { control, setEditingAppliance, setActiveRemoteAppliance, pendingCommands } = useSmartHome();

  const state = appliance.reportedState || {};
  const isPending = !!pendingCommands[appliance.id];
  const isOn = !!state.power;
  const volume = state.volume !== undefined ? state.volume : 25;
  const isMuted = !!state.isMuted;
  const channel = state.channel || 1;
  const source = state.source || 'HDMI 1';
  const lastCommand = state.lastCommand || 'Standby';

  // Local slider value for smooth UX (debounce the MQTT command)
  const [localVolume, setLocalVolume] = useState(volume);
  const debounceRef = useRef(null);

  // Keep local volume in sync with external updates (e.g. from Virtual Remote or WebSocket)
  useEffect(() => {
    setLocalVolume(volume);
  }, [volume]);

  const handleToggle = (checked) => {
    control(appliance.id, { power: checked, lastCommand: checked ? 'Power ON' : 'Power OFF' });
  };

  // Smooth local update, debounced MQTT send (300ms after user stops dragging)
  const handleVolumeChange = useCallback((newVol) => {
    setLocalVolume(newVol);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      control(appliance.id, { power: true, volume: newVol, isMuted: false, lastCommand: `Vol ${newVol}` });
    }, 300);
  }, [appliance.id, control]);

  const handleMuteToggle = () => {
    control(appliance.id, { power: true, isMuted: !isMuted, lastCommand: isMuted ? 'Unmute' : 'Mute' });
  };

  const handleChannelAdjust = (delta) => {
    const newCh = Math.max(1, channel + delta);
    control(appliance.id, { power: true, channel: newCh, lastCommand: `Ch ${newCh}` });
  };

  const handleSourceSelect = (src) => {
    control(appliance.id, { power: true, source: src, lastCommand: `Input: ${src}` });
  };

  const sources = appliance.features?.sourceList || ['HDMI 1', 'HDMI 2', 'Netflix', 'YouTube'];

  return (
    <div
      className={`glass-card rounded-2xl p-5 relative overflow-hidden transition-all duration-300 border ${
        isOn
          ? 'border-indigo-500/40 shadow-glow-indigo/20'
          : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      {/* Background glow when ON */}
      {isOn && (
        <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
              isOn
                ? 'bg-gradient-to-tr from-indigo-500 to-purple-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            <Tv className="w-6 h-6" />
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

      {/* Power & TV Quick Controls */}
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

        {/* Volume & Mute Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
              )}
              Volume Level
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleMuteToggle}
                disabled={isPending}
                className={`text-[11px] font-medium px-2 py-0.5 rounded border transition-colors ${
                  isMuted
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
              >
                {isMuted ? 'MUTED' : 'Mute'}
              </button>
              <span className="text-xs font-semibold text-slate-200">{isMuted ? '0' : localVolume}%</span>
            </div>
          </div>

          <Slider
            id={`slider-${appliance.id}`}
            value={!isMuted ? localVolume : 0}
            min={0}
            max={100}
            onChange={handleVolumeChange}
            disabled={isPending}
            accentColor="indigo"
          />
        </div>

        {/* Quick Channel Up/Down & Current Input */}
        <div className="grid grid-cols-2 gap-2">
          <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Channel</span>
              <span className="text-base font-bold text-white">{isOn ? `CH ${channel}` : `CH ${channel} (Off)`}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleChannelAdjust(-1)}
                disabled={isPending}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center border border-slate-700 disabled:opacity-40"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                onClick={() => handleChannelAdjust(1)}
                disabled={isPending}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center border border-slate-700 disabled:opacity-40"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col justify-center">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Input Source</span>
            <span className="text-sm font-semibold text-indigo-300 truncate">{isOn ? source : `${source} (Standby)`}</span>
          </div>
        </div>

        {/* Input Source Presets */}
        <div className="grid grid-cols-4 gap-1.5">
          {sources.map((src) => {
            const isSelected = isOn && source === src;
            return (
              <button
                key={src}
                disabled={isPending}
                onClick={() => handleSourceSelect(src)}
                className={`py-1 px-1.5 rounded-lg text-[11px] font-medium border transition-all text-center truncate ${
                  isSelected
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200'
                }`}
              >
                {src}
              </button>
            );
          })}
        </div>

        {/* Virtual TV Remote Launcher */}
        <button
          onClick={() => setActiveRemoteAppliance(appliance)}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-slate-800 to-slate-800/90 hover:from-indigo-950/40 hover:to-purple-950/40 border border-slate-700 hover:border-indigo-500/50 text-slate-200 hover:text-indigo-300 text-xs font-semibold transition-all group"
        >
          <Radio className="w-4 h-4 text-indigo-400 group-hover:scale-110 transition-transform" />
          <span>Open Virtual TV Remote & IR Learning</span>
        </button>
      </div>

      {/* Footer Info */}
      <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
        <span>Last Action: {lastCommand}</span>
        <span>IR Protocol: Sony 12-Bit</span>
      </div>
    </div>
  );
};

export default TVCard;
