import React from 'react';
import { Radio, WifiOff } from 'lucide-react';
import ApplianceIllustration from './ApplianceIllustration';

/**
 * Calculates human-readable live status string according to appliance type & reported state.
 */
export const getApplianceLiveStatus = (appliance) => {
  const isOn = !!appliance?.reportedState?.power;
  if (!isOn) return 'Off';

  const state = appliance?.reportedState || {};
  switch (appliance?.type) {
    case 'ac': {
      const temp = state.targetTemperature ?? state.temperature ?? 24;
      const mode = (state.mode || 'cool').charAt(0).toUpperCase() + (state.mode || 'cool').slice(1);
      return `${temp}°C · ${mode}`;
    }
    case 'fan': {
      const speed = state.speed ?? 60;
      const preset = state.preset || (speed <= 33 ? 'Low' : speed <= 66 ? 'Medium' : 'High');
      return `Speed ${speed}% · ${preset}`;
    }
    case 'refrigerator':
    case 'fridge': {
      const temp = state.fridgeTemp ?? state.targetFridgeTemp ?? 3.5;
      const mode = (state.coolingMode || 'optimal').replace('_', ' ');
      const modeCapitalized = mode.charAt(0).toUpperCase() + mode.slice(1);
      return `${temp}°C · ${modeCapitalized}`;
    }
    case 'washing_machine':
    case 'washer': {
      const status = state.status === 'running' ? 'Running' : (state.status || 'Ready');
      const statusCap = status.charAt(0).toUpperCase() + status.slice(1);
      const program = state.program || 'Cotton Eco';
      return `${statusCap} · ${program}`;
    }
    case 'tv': {
      const vol = state.isMuted ? 'Muted' : `Vol ${state.volume ?? 25}`;
      const src = state.source || 'HDMI 1';
      return `${vol} · ${src}`;
    }
    case 'light': {
      const brightness = state.brightness ?? 85;
      let tone = 'Natural';
      const temp = state.colorTemp;
      if (temp) {
        if (temp > 5500) tone = 'Cool';
        else if (temp > 4200) tone = 'Daylight';
        else if (temp > 3000) tone = 'Natural';
        else tone = 'Warm';
      }
      return `${brightness}% · ${tone}`;
    }
    case 'oven': {
      const temp = state.temperature ?? 180;
      const mode = (state.mode || 'Bake').charAt(0).toUpperCase() + (state.mode || 'Bake').slice(1);
      return `${temp}°C · ${mode}`;
    }
    default:
      return 'Active';
  }
};

/**
 * ApplianceCard
 * Large clickable card conforming to "Slate & Teal" specifications:
 * - 150px tall rounded visual area (Navy #243B6B when ON, soft tint #E2E9F5 when OFF)
 * - Name, Room, live status text
 * - Status dot: Teal #137C77 when ON, Grey #8A96AB when OFF, Amber when Node Offline
 * - Zero controls on the card itself (opens modal on click)
 */
export const ApplianceCard = ({ appliance, onClick, isNodeOnline = true, nodeName = null }) => {
  // If the microcontroller node is offline, the appliance cannot be powered on or reachable
  const isOnline = isNodeOnline !== false;
  const isOn = isOnline && !!appliance?.reportedState?.power;
  const statusText = !isOnline ? 'Hardware Disconnected' : getApplianceLiveStatus(appliance);

  const displayNodeName =
    nodeName ||
    appliance?.hardware?.nodeName?.replace('ESP32 ', '') ||
    appliance?.deviceId ||
    'ESP32';

  return (
    <button
      type="button"
      onClick={() => onClick(appliance)}
      aria-label={`Open controls for ${appliance?.name || 'Appliance'}`}
      className={`w-full text-left bg-white border rounded-[22px] p-4 sm:p-5 transition-all duration-200 group flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#243B6B] min-h-[285px] ${
        isOnline
          ? 'border-[#D5DDEA] hover:border-[#243B6B]/40 hover:shadow-md active:scale-[0.99]'
          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 opacity-90'
      }`}
    >
      {/* 150px tall rounded illustration area */}
      <div className="w-full relative">
        <ApplianceIllustration
          type={appliance?.type}
          isOn={isOn}
          className={`rounded-[16px] shadow-sm transition-opacity ${!isOnline ? 'opacity-70 grayscale-[25%]' : ''}`}
        />
        {!isOnline && (
          <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-900/75 backdrop-blur-sm text-amber-300 border border-amber-400/30 text-[10px] font-bold flex items-center gap-1 shadow-sm">
            <WifiOff className="w-3 h-3 text-amber-400" />
            <span>Node Offline</span>
          </div>
        )}
      </div>

      {/* Appliance Info & Live Status */}
      <div className="w-full mt-4 flex flex-col gap-1">
        {/* Room tag & Status dot */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 truncate">
            <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A] truncate">
              {appliance?.room || 'General Room'}
            </span>
            {(appliance?.type === 'ac' || appliance?.type === 'tv' || appliance?.features?.irControl) && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#137C77]/10 text-[#137C77] border border-[#137C77]/25 flex items-center gap-1">
                <Radio className="w-2.5 h-2.5" />
                Remote
              </span>
            )}
          </div>

          {/* Status Dot */}
          <div
            className="flex items-center gap-1.5 flex-shrink-0"
            title={!isOnline ? 'Hardware Node Disconnected' : isOn ? 'Powered On' : 'Powered Off'}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full transition-colors duration-300 ${
                !isOnline
                  ? 'bg-amber-400/90 ring-4 ring-amber-400/20'
                  : isOn
                  ? 'bg-[#137C77] ring-4 ring-[#137C77]/20'
                  : 'bg-[#8A96AB]'
              }`}
            />
          </div>
        </div>

        {/* Appliance Name */}
        <h3 className="text-base sm:text-lg font-bold text-[#14213D] leading-snug truncate group-hover:text-[#243B6B] transition-colors">
          {appliance?.name || 'Unnamed Device'}
        </h3>

        {/* Live Status Text */}
        <p
          className={`text-sm font-medium transition-colors ${
            !isOnline
              ? 'text-amber-700 font-semibold'
              : isOn
              ? 'text-[#14213D]'
              : 'text-[#8A96AB]'
          }`}
        >
          {statusText}
        </p>

        {/* Hardware Node & Pin Mapping Badge */}
        {appliance?.hardware && (
          <div className="mt-2 pt-2 border-t border-[#E2E9F5] flex items-center justify-between gap-2 text-[11px] font-semibold text-[#52607A]">
            <span className={`truncate font-mono ${isOnline ? 'text-[#243B6B]' : 'text-slate-400 line-through'}`}>
              {displayNodeName}
            </span>
            {isOnline ? (
              appliance.hardware.buttonPin ? (
                <span className="px-2 py-0.5 rounded-md bg-[#E2E9F5] text-[#243B6B] text-[10px] font-bold shrink-0">
                  Btn: {appliance.hardware.buttonPin}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                  Active
                </span>
              )
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold shrink-0">
                Disconnected
              </span>
            )}
          </div>
        )}
      </div>
    </button>
  );
};

export default ApplianceCard;
