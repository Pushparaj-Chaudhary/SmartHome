import React, { useState } from 'react';
import { Lightbulb, Sun, Palette, MoreVertical } from 'lucide-react';
import Toggle from '../common/Toggle';
import Slider from '../common/Slider';
import StatusBadge from '../common/StatusBadge';
import { useSmartHome } from '../../context/SmartHomeContext';

const LightCard = ({ appliance }) => {
  const { control, setEditingAppliance, pendingCommands } = useSmartHome();
  const [showColorPicker, setShowColorPicker] = useState(false);

  const state = appliance.reportedState || {};
  const isPending = !!pendingCommands[appliance.id];
  const isOn = !!state.power;
  const brightness = state.brightness !== undefined ? state.brightness : 75;
  const color = state.color || '#3b82f6';

  const handleToggle = (checked) => {
    control(appliance.id, { power: checked });
  };

  const handleBrightnessChange = (val) => {
    control(appliance.id, { brightness: val, power: val > 0 ? true : false });
  };

  const handleColorChange = (newColor) => {
    control(appliance.id, { color: newColor });
  };

  const colorPresets = [
    { name: 'Warm White', hex: '#fbbf24' },
    { name: 'Cool Daylight', hex: '#67e8f9' },
    { name: 'Cyber Neon', hex: '#3b82f6' },
    { name: 'Violet Mood', hex: '#a855f7' },
    { name: 'Emerald Calm', hex: '#10b981' }
  ];

  return (
    <div
      className={`glass-card rounded-2xl p-5 relative overflow-hidden transition-all duration-300 border ${
        isOn
          ? 'border-cyan-500/40 shadow-glow-cyan/20'
          : 'border-slate-800/80 bg-slate-900/40'
      }`}
    >
      {/* Background radial glow when ON */}
      {isOn && (
        <div
          className="absolute -top-12 -right-12 w-36 h-36 rounded-full blur-3xl opacity-30 pointer-events-none transition-all duration-500"
          style={{ backgroundColor: color }}
        />
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
              isOn
                ? 'bg-gradient-to-tr from-cyan-500 to-blue-600 text-white shadow-md'
                : 'bg-slate-800 text-slate-500'
            }`}
            style={isOn ? { boxShadow: `0 0 16px ${color}66` } : {}}
          >
            <Lightbulb
              className={`w-6 h-6 transition-transform ${isOn ? 'scale-110' : 'scale-95'}`}
              style={isOn ? { color: '#ffffff' } : {}}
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

      {/* Primary Toggle & Brightness */}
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

        {/* Brightness Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5 text-cyan-400" />
              Brightness
            </span>
            <span className="text-xs font-semibold text-slate-200">{brightness}%</span>
          </div>

          <Slider
            id={`slider-${appliance.id}`}
            value={isOn ? brightness : 0}
            min={0}
            max={100}
            onChange={handleBrightnessChange}
            disabled={!isOn || isPending}
            accentColor="cyan"
          />

          {/* Quick Brightness Presets */}
          {isOn && (
            <div className="flex items-center justify-between gap-1 pt-1">
              {[25, 50, 75, 100].map((preset) => (
                <button
                  key={preset}
                  onClick={() => handleBrightnessChange(preset)}
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md border transition-all ${
                    brightness === preset
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RGB / Ambient Color Palette */}
        {appliance.features?.rgbSupport && isOn && (
          <div className="pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-purple-400" />
                Color Scene
              </span>
              <button
                onClick={() => setShowColorPicker(!showColorPicker)}
                className="text-[11px] text-cyan-400 hover:underline"
              >
                {showColorPicker ? 'Hide' : 'Presets'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {colorPresets.map((c) => (
                <button
                  key={c.name}
                  onClick={() => handleColorChange(c.hex)}
                  title={c.name}
                  className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${
                    color === c.hex ? 'border-white scale-110 shadow-sm' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => handleColorChange(e.target.value)}
                className="w-6 h-6 rounded-full overflow-hidden cursor-pointer bg-transparent border-0"
                title="Custom color"
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
        <span>Draw: {isOn ? `${Math.round((brightness / 100) * 25)}W` : '0W'}</span>
        <span>Node: {appliance.deviceId || 'ESP32'}</span>
      </div>
    </div>
  );
};

export default LightCard;
