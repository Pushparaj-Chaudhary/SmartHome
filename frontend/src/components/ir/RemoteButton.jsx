import React, { useState, useRef } from 'react';
import { Sparkles } from 'lucide-react';

const RemoteButton = ({
  name,
  type,
  icon: Icon,
  command,
  onPress,
  onLearn,
  colorScheme = 'slate', // slate, cyan, red, amber, indigo, teal
  className = '',
  disabled = false
}) => {
  const [isPressing, setIsPressing] = useState(false);
  const timerRef = useRef(null);
  const isLongPressRef = useRef(false);

  const isLearned = !!command?.isLearned;
  const hasCustomWidth = className.includes('w-');

  const handlePointerDown = () => {
    if (disabled) return;
    setIsPressing(true);
    isLongPressRef.current = false;

    // Support long-press on touch / mobile devices to trigger learn modal
    if (onLearn) {
      timerRef.current = setTimeout(() => {
        isLongPressRef.current = true;
        setIsPressing(false);
        onLearn();
      }, 650);
    }
  };

  const handlePointerUp = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (isLongPressRef.current) return;
    if (!isPressing) return;
    setIsPressing(false);

    if (isLearned && onPress) {
      onPress(command);
    } else if (!isLearned && onLearn) {
      onLearn();
    }
  };

  const handlePointerLeave = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPressing(false);
  };

  const schemeStyles = {
    slate:
      'bg-[#1e293b] hover:bg-[#283850] text-[#E2E9F5] border-[#334155] active:bg-[#0f172a] active:translate-y-0.5',
    red:
      'bg-[#dc2626] hover:bg-[#ef4444] text-white border-[#b91c1c] active:bg-[#991b1b] active:translate-y-0.5 shadow-sm',
    cyan:
      'bg-[#0891b2] hover:bg-[#06b6d4] text-white border-[#0e7490] active:bg-[#155e75] active:translate-y-0.5 shadow-sm',
    teal:
      'bg-[#137C77] hover:bg-[#179690] text-white border-[#0d5955] active:bg-[#0c4b48] active:translate-y-0.5 shadow-sm',
    amber:
      'bg-[#d97706] hover:bg-[#f59e0b] text-white border-[#b45309] active:bg-[#92400e] active:translate-y-0.5 shadow-sm',
    indigo:
      'bg-[#243B6B] hover:bg-[#2f4b85] text-white border-[#1b2d52] active:bg-[#182849] active:translate-y-0.5 shadow-sm'
  };

  return (
    <div className={`relative group ${hasCustomWidth ? 'w-fit inline-flex' : 'w-full'}`}>
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerLeave}
        onContextMenu={(e) => {
          if (onLearn) {
            e.preventDefault();
            onLearn();
          }
        }}
        disabled={disabled}
        aria-label={name || (command?.buttonName ? `${command.buttonName} button` : 'Remote control button')}
        title={
          isLearned
            ? `${name || 'Button'} (Learned: ${command.protocol || 'IR'} • Hex: ${command.data || 'Configured'})`
            : `${name || 'Button'} (Click or use ✨ to learn hexcode)`
        }
        className={`relative flex items-center justify-center gap-2 min-h-[48px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold select-none transition-all duration-100 shadow-md ${
          hasCustomWidth ? '' : 'w-full'
        } ${schemeStyles[colorScheme] || schemeStyles.slate} ${
          isPressing ? 'scale-[0.97] shadow-inner brightness-90' : 'hover:brightness-110'
        } ${!isLearned ? 'border-dashed border-slate-500/80 opacity-85' : ''} ${className}`}
      >
        {Icon && <Icon className="w-4 h-4 shrink-0" />}
        {name && <span className="truncate">{name}</span>}

        {/* Status indicator: teal/green if learned, amber if unlearned */}
        <span
          className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full transition-colors ${
            isLearned ? 'bg-[#10b981] ring-2 ring-[#10b981]/30' : 'bg-amber-400'
          }`}
          title={isLearned ? 'Code Learned & Ready' : 'Unlearned Button'}
        />
      </button>

      {/* Learn / Re-learn hexcode button kept on top-right of the button */}
      {onLearn && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onLearn();
          }}
          className={`absolute -top-1.5 -right-1.5 flex items-center justify-center w-5 h-5 rounded-full bg-[#0f172a] border shadow-lg z-20 hover:scale-110 active:scale-95 transition-all ${
            isLearned
              ? 'border-cyan-400 text-cyan-300 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
              : 'border-amber-400 text-amber-300 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
          }`}
          title={
            isLearned
              ? `Re-learn IR hexcode for ${name || 'button'} (Current: ${command?.data || command?.protocol || 'Learned'})`
              : `Learn IR hexcode for ${name || 'button'}`
          }
          aria-label={
            isLearned
              ? `Re-learn IR hexcode for ${name || 'button'}`
              : `Learn IR hexcode for ${name || 'button'}`
          }
        >
          <Sparkles className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};

export default RemoteButton;
