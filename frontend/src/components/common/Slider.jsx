import React from 'react';

const Slider = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  disabled = false,
  unit = '%',
  label,
  accentColor = 'cyan', // cyan, amber, indigo, emerald
  id
}) => {
  const percentage = Math.round(((value - min) / (max - min)) * 100);

  const colorStyles = {
    cyan: 'from-cyan-500 to-blue-500',
    amber: 'from-amber-400 to-orange-500',
    indigo: 'from-indigo-500 to-purple-500',
    emerald: 'from-emerald-400 to-teal-500'
  };

  return (
    <div className={`w-full ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      {(label || unit) && (
        <div className="flex items-center justify-between mb-2">
          {label && <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">{label}</span>}
          <span className="text-sm font-semibold text-slate-200 tabular-nums">
            {value}
            <span className="text-xs text-slate-400 ml-0.5">{unit}</span>
          </span>
        </div>
      )}
      <div className="relative flex items-center select-none">
        <input
          type="range"
          id={id}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer focus:outline-none"
        />
        {/* Active progress fill */}
        <div
          className={`absolute left-0 h-2 rounded-l-lg pointer-events-none bg-gradient-to-r ${colorStyles[accentColor] || colorStyles.cyan}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

export default Slider;
