import React from 'react';

const Toggle = ({ checked, onChange, disabled = false, size = 'md', label, id }) => {
  const isSm = size === 'sm';

  return (
    <label
      htmlFor={id}
      className={`inline-flex items-center gap-3 cursor-pointer select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : ''
      }`}
    >
      <div className="relative">
        <input
          type="checkbox"
          id={id}
          checked={checked}
          disabled={disabled}
          onChange={(e) => !disabled && onChange(e.target.checked)}
          className="sr-only"
        />
        <div
          className={`transition-all duration-300 ease-in-out rounded-full border ${
            isSm ? 'w-10 h-5' : 'w-14 h-7'
          } ${
            checked
              ? 'bg-[#137C77] border-[#137C77] shadow-sm'
              : 'bg-[#D5DDEA] border-[#C4CFDF]'
          }`}
        />
        <div
          className={`absolute top-0.5 left-0.5 rounded-full bg-white transition-all duration-300 ease-in-out shadow-sm ${
            isSm ? 'w-4 h-4' : 'w-6 h-6'
          } ${
            checked
              ? isSm
                ? 'translate-x-5'
                : 'translate-x-7'
              : 'translate-x-0'
          }`}
        />
      </div>
      {label && <span className="text-sm font-semibold text-[#14213D]">{label}</span>}
    </label>
  );
};

export default Toggle;
