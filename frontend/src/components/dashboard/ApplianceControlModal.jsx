import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Minus,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Snowflake,
  Flame,
  Wind,
  RotateCw,
  Volume2,
  VolumeX,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Home,
  ArrowLeft,
  Menu,
  Sparkles,
  Sliders,
  Zap,
  Info,
  Tv,
  CheckCircle2,
  AlertCircle,
  WifiOff
} from 'lucide-react';
import ApplianceIllustration from './ApplianceIllustration';
import { getApplianceLiveStatus } from './ApplianceCard';
import RemoteButton from '../ir/RemoteButton';
import { getIRCommands, sendIRCommand } from '../../services/api';
import { useSmartHome } from '../../context/SmartHomeContext';

/**
 * ApplianceControlModal
 *
 * Operational Architecture:
 * - For IR-capable appliances (AC & TV):
 *   1. "Smart Controls" tab controls ONLY the physical push button / relay operation (Mains Current ON/OFF).
 *      No temperature, mode, fan speed, or volume operations exist here because on physical hardware,
 *      those are not on the wall push button.
 *   2. "Physical IR Remote" tab handles ALL other operations (Temperature Up/Down, Operating Mode,
 *      Fan Speed, Swing, Volume, Channel, D-Pad, Mute, Source) exclusively via IR blasts (ESP32 GPIO 14).
 *   3. If the physical push button is OFF, current is completely cut and the remote reflects "No Mains Current".
 *
 * - For Non-IR appliances (Fan, Fridge, Washer, Light, Oven):
 *   Standard smart controls (sliders, steppers, presets) remain available in Smart Controls.
 */

// Reusable Pill Component (Min 48px touch target) - module level for stable React rendering
const Pill = ({ label, isSelected, onClick, disabled = false }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`min-h-[48px] px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-colors duration-150 flex items-center justify-center text-center select-none ${
      isSelected
        ? 'bg-[#243B6B] text-white shadow-sm ring-2 ring-[#243B6B]/20'
        : 'bg-white border border-[#D5DDEA] text-[#52607A] hover:border-[#BFC9DA] hover:text-[#14213D] active:scale-95'
    }`}
  >
    {label}
  </button>
);

// Reusable Stepper Component (Min 48px buttons) - module level for stable React rendering
const Stepper = ({ label, value, displayValue, onDecrement, onIncrement, unit = '', disabled = false }) => (
  <div className="flex flex-col gap-2">
    <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
      {label}
    </span>
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={disabled}
        onClick={onDecrement}
        aria-label={`Decrease ${label}`}
        className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white border border-[#D5DDEA] text-[#14213D] active:scale-95 active:bg-[#E2E9F5] disabled:opacity-40 flex items-center justify-center shadow-sm select-none"
      >
        <Minus className="w-5 h-5 pointer-events-none" />
      </button>

      <div className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#E2E9F5]/60 border border-[#D5DDEA] flex items-center justify-center text-lg sm:text-xl font-bold text-[#14213D] select-none">
        {displayValue || `${value}${unit}`}
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={onIncrement}
        aria-label={`Increase ${label}`}
        className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white border border-[#D5DDEA] text-[#14213D] active:scale-95 active:bg-[#E2E9F5] disabled:opacity-40 flex items-center justify-center shadow-sm select-none"
      >
        <Plus className="w-5 h-5 pointer-events-none" />
      </button>
    </div>
  </div>
);

export const ApplianceControlModal = ({
  appliance,
  isOpen,
  onClose,
  onControl,
  isNodeOnline = true,
  nodeName = null
}) => {
  const { addNotification, setLearningModalData } = useSmartHome();

  const isIR =
    appliance?.type === 'ac' ||
    appliance?.type === 'tv' ||
    !!appliance?.features?.irControl;

  // Active view tab for IR appliances: 'remote' by default
  const [activeTab, setActiveTab] = useState('remote');

  // IR Remote State
  const [commands, setCommands] = useState([]);
  const [loadingCommands, setLoadingCommands] = useState(false);
  const [transmitting, setTransmitting] = useState(false);
  const [lastTransmitted, setLastTransmitted] = useState(null);

  // Reset tab to 'remote' ONLY when freshly opening the modal or switching to another appliance
  const prevOpenRef = useRef(false);
  const prevApplianceIdRef = useRef(null);

  useEffect(() => {
    if (isOpen && (!prevOpenRef.current || prevApplianceIdRef.current !== appliance?.id)) {
      if (isIR) setActiveTab('remote');
    }
    prevOpenRef.current = isOpen;
    prevApplianceIdRef.current = appliance?.id;
  }, [isOpen, appliance?.id, isIR]);

  // Close on Escape key & manage body scroll
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  // Load IR commands for this appliance
  const loadCommands = async () => {
    if (!appliance?.id || !isIR) return;
    try {
      setLoadingCommands(true);
      const res = await getIRCommands(appliance.id);
      if (res.data?.data) {
        setCommands(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load IR commands:', err);
    } finally {
      setLoadingCommands(false);
    }
  };

  useEffect(() => {
    if (isOpen && isIR) {
      loadCommands();
    }
  }, [isOpen, appliance?.id, isIR]);

  if (!isOpen || !appliance) return null;

  const isOn = !!appliance.reportedState?.power;
  const statusText = getApplianceLiveStatus(appliance);
  const state = appliance.reportedState || {};

  const handleTogglePower = () => {
    if (!isNodeOnline) {
      addNotification({
        type: 'warning',
        title: 'Hardware Offline',
        message: `${nodeName || 'ESP32'} is currently disconnected. Power on the hardware node to control this appliance.`
      });
      return;
    }
    onControl(appliance.id, { power: !isOn });
  };

  // Find command in database
  const findCmd = (buttonName) => {
    return commands.find(
      (c) => c.buttonName.toLowerCase() === buttonName.toLowerCase()
    );
  };

  // Open learning modal for a remote button
  const openLearnModal = (btnName, btnType = 'custom') => {
    setLearningModalData({
      applianceId: appliance.id,
      applianceName: appliance.name,
      buttonName: btnName,
      buttonType: btnType,
      existingCommand: findCmd(btnName),
      onComplete: loadCommands
    });
  };

  // Execute IR blast via ESP32 GPIO 14 & sync state
  const handleSendIR = async (buttonName, buttonType, stateUpdates = {}) => {
    if (!isNodeOnline) {
      addNotification({
        type: 'warning',
        title: 'Hardware Offline',
        message: `${nodeName || 'ESP32'} is disconnected. Power on the hardware node to send IR commands.`
      });
      return;
    }
    setTransmitting(true);
    setLastTransmitted(buttonName);

    const isAc = appliance.type === 'ac';
    const isAcBuiltInButton = isAc && ['power', 'mode', 'fan_speed', 'temp_up', 'temp_down', 'turbo', 'eco', 'swing'].includes(buttonType);

    const cmd = findCmd(buttonName);

    try {
      // For AC, do NOT replay the learned raw "Power" code (skip sendIRCommand for the AC power, mode, temperature and fan buttons);
      // the ESP32 builds the full Daikin frame itself from {power, temperature, mode, fan}.
      // Keep the learned-code path for the TV and for any other IR device exactly as it is.
      if (cmd?.id && !isAcBuiltInButton) {
        await sendIRCommand(cmd.id);
      }

      // Optimistically sync state with outer dashboard
      if (Object.keys(stateUpdates).length > 0) {
        await onControl(appliance.id, stateUpdates, { wait: false });
      }

      const txPin = isAc ? 'GPIO 19' : 'GPIO 15';
      addNotification({
        type: 'info',
        title: `${appliance.name} • IR Signal Sent`,
        message: `Command "${buttonName}" transmitted via ESP32 ${txPin}.`
      });
    } catch (err) {
      console.error('IR transmission error:', err);
      addNotification({
        type: 'error',
        title: 'Transmission Notice',
        message: 'Sent command to ESP32 node. Check hardware connection.'
      });
    } finally {
      setTimeout(() => setTransmitting(false), 400);
    }
  };

  if (!isOpen || !appliance) return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-appliance-name"
      className="fixed inset-0 top-0 left-0 right-0 bottom-0 w-screen h-screen min-h-screen z-[100] overflow-y-auto"
    >
      {/* Dedicated full-viewport backdrop overlay */}
      <div
        className="fixed inset-0 top-0 left-0 right-0 bottom-0 w-screen h-screen bg-[#14213D]/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Center alignment wrapper */}
      <div className="flex min-h-full items-center justify-center p-4 sm:p-6">
        {/* Modal Dialog Card */}
        <div
          className="relative w-full max-w-[540px] bg-white rounded-[24px] border border-[#D5DDEA] shadow-2xl p-6 sm:p-7 flex flex-col gap-5 my-8 z-10 max-h-[92vh] overflow-y-auto scrollbar-thin"
          onClick={(e) => e.stopPropagation()}
        >
        
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#D5DDEA]">
          <div className="flex items-center gap-3.5">
            {/* Appliance icon preview */}
            <div className="w-14 h-14 rounded-[14px] overflow-hidden flex-shrink-0 border border-[#D5DDEA] bg-[#E2E9F5]">
              <ApplianceIllustration
                type={appliance.type}
                isOn={isOn}
                className="w-full h-full p-1"
              />
            </div>

            {/* Title & Room */}
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                  {appliance.room || 'General Room'}
                </span>
                {isIR && (
                  <span className="px-2 py-0.5 rounded-full bg-[#137C77]/10 text-[#137C77] text-[10px] font-bold border border-[#137C77]/30 flex items-center gap-1">
                    <Radio className="w-2.5 h-2.5" />
                    IR Controlled
                  </span>
                )}
              </div>

              <h2
                id="modal-appliance-name"
                className="text-xl sm:text-2xl font-bold text-[#14213D] leading-tight"
              >
                {appliance.name}
              </h2>

              {/* Status indicator */}
              <div className="flex items-center gap-2 mt-0.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isOn ? 'bg-[#137C77]' : 'bg-[#8A96AB]'
                  }`}
                />
                <span className="text-xs font-semibold text-[#52607A]">
                  {statusText}
                </span>
              </div>
            </div>
          </div>

          {/* Close Button (Min 48px touch target) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full border border-[#D5DDEA] bg-white hover:bg-[#E2E9F5] text-[#52607A] hover:text-[#14213D] active:scale-95 flex items-center justify-center transition-all flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hardware Node & Pin Assignment Strip */}
        {appliance.hardware && (
          <div className="rounded-xl bg-[#E2E9F5]/60 border border-[#D5DDEA] px-3.5 py-2.5 text-xs flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#243B6B]">{appliance.hardware.nodeName}</span>
              {appliance.hardware.buttonPin && (
                <span className="px-2 py-0.5 rounded bg-white border border-[#D5DDEA] text-[11px] font-mono font-bold text-[#137C77]">
                  Button: {appliance.hardware.buttonPin}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#52607A] font-mono">
              Pin: {appliance.hardware.outputPin}
            </div>
          </div>
        )}

        {/* Offline Warning Banner */}
        {!isNodeOnline && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200/90 p-4 flex items-start gap-3.5 text-amber-950 shadow-sm animate-in fade-in duration-200">
            <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-700 mt-0.5">
              <WifiOff className="w-5 h-5" />
            </div>
            <div className="flex-1 text-xs">
              <h5 className="font-bold text-sm text-amber-900">
                {nodeName || 'Microcontroller Node'} is Offline
              </h5>
              <p className="text-amber-700/90 mt-0.5 leading-relaxed">
                This appliance is physically wired to <strong>{nodeName || 'ESP32'}</strong>, which is currently disconnected. Power on the hardware node to send commands and receive live sensor feedback.
              </p>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB SELECTOR (FOR IR APPLIANCES LIKE AC & TV)
           ======================================================== */}
        {isIR && (
          <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#E2E9F5] border border-[#D5DDEA]">
            <button
              type="button"
              onClick={() => setActiveTab('remote')}
              className={`flex-1 min-h-[44px] py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                activeTab === 'remote'
                  ? 'bg-[#243B6B] text-white shadow-sm'
                  : 'text-[#52607A] hover:text-[#14213D]'
              }`}
            >
              <Radio className={`w-4 h-4 ${activeTab === 'remote' ? 'text-[#a5f3fc]' : 'text-[#137C77]'}`} />
              <span>Physical IR Remote</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('controls')}
              className={`flex-1 min-h-[44px] py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
                activeTab === 'controls'
                  ? 'bg-[#243B6B] text-white shadow-sm'
                  : 'text-[#52607A] hover:text-[#14213D]'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>Push Button Power</span>
            </button>
          </div>
        )}

        {/* ========================================================
            TAB 1: PHYSICAL IR REMOTE (ALL OTHER OPERATIONS DONE BY IR)
           ======================================================== */}
        {isIR && activeTab === 'remote' && (
          <div className="flex flex-col gap-4 animate-in fade-in duration-200">
            {/* Warning banner when physical push-button power is OFF (Current Cut) */}
            {!isOn && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 text-xs">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Mains Current is Cut:</strong> The physical push button is OFF. Turn it ON to supply electrical current to the appliance.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleTogglePower}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#243B6B] hover:bg-[#1b2c52] text-white font-bold text-xs whitespace-nowrap self-start sm:self-auto transition-colors shadow-sm"
                >
                  Turn ON Current
                </button>
              </div>
            )}

            {/* Remote Wand Chassis Shell */}
            <div className="relative w-full bg-[#0f172a] rounded-[26px] border-2 border-[#1e293b] p-5 shadow-xl text-white overflow-hidden flex flex-col gap-4">
              
              {/* Top IR Emitter Dome Lens */}
              <div className="flex items-center justify-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#1e293b] border border-[#334155] shadow-inner">
                  <span
                    className={`w-2.5 h-2.5 rounded-full transition-all duration-150 ${
                      transmitting
                        ? 'bg-rose-500 shadow-[0_0_14px_#f43f5e] scale-125 animate-ping'
                        : 'bg-[#475569]'
                    }`}
                  />
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#94a3b8]">
                    {transmitting ? 'TRANSMITTING IR (GPIO 14)' : 'IR EMITTER READY'}
                  </span>
                </div>
              </div>

              {/* ────────────────────────────────────────────────────────
                  A) AIR CONDITIONER REAL REMOTE
                 ──────────────────────────────────────────────────────── */}
              {appliance.type === 'ac' && (
                <>
                  {/* Virtual Backlit LCD Remote Screen */}
                  <div
                    className={`p-4 rounded-2xl border font-mono transition-all duration-300 shadow-inner ${
                      isOn
                        ? 'bg-[#06242b] border-[#155e75] text-[#a5f3fc]'
                        : 'bg-[#111827] border-[#374151] text-[#6b7280]'
                    }`}
                  >
                    {/* LCD Top Status Line */}
                    <div className="flex items-center justify-between text-xs pb-1.5 border-b border-[#155e75]/40 font-semibold tracking-wider">
                      {isOn ? (
                        <>
                          <span className="uppercase flex items-center gap-1 text-[#38bdf8]">
                            <Snowflake className="w-3.5 h-3.5" />
                            {(state.mode || 'cool').toUpperCase()}
                          </span>
                          <span className="uppercase text-[#22d3ee]">
                            FAN: {(state.fanSpeed || 'auto').toUpperCase()}
                          </span>
                          <span className="text-[#a5f3fc]">SWING ON</span>
                        </>
                      ) : (
                        <span className="text-[#94a3b8] w-full text-center tracking-widest font-mono">
                          — NO ELECTRICAL CURRENT (PUSH BUTTON OFF) —
                        </span>
                      )}
                    </div>

                    {/* LCD Main Temperature Display */}
                    <div className="flex items-center justify-between py-2">
                      <div className="flex items-baseline">
                        <span className="text-4xl sm:text-5xl font-black tracking-tight text-white font-mono">
                          {isOn ? (state.targetTemperature ?? state.temperature ?? 24) : '--'}
                        </span>
                        <span className="text-2xl font-bold ml-1 text-[#38bdf8]">°C</span>
                      </div>

                      <div className="text-right text-[11px] leading-tight">
                        <p className="text-[#38bdf8] font-bold">
                          LAST TX: {lastTransmitted || 'STANDBY'}
                        </p>
                        <p className="text-[10px] text-[#0ea5e9]/80 font-mono mt-0.5">
                          PROTOCOL: DAIKIN176 (176-BIT)
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Remote Rubberized Buttons Row 1: Power, Mode, Fan Speed */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <RemoteButton
                      name="IR Power"
                      icon={Power}
                      colorScheme="red"
                      command={findCmd('Power')}
                      onPress={() =>
                        handleSendIR('Power', 'power', {
                          power: !isOn,
                          lastCommand: isOn ? 'IR Standby' : 'IR On'
                        })
                      }
                      onLearn={() => openLearnModal('Power', 'power')}
                    />

                    <RemoteButton
                      name="Mode"
                      icon={Snowflake}
                      colorScheme="slate"
                      command={findCmd('Mode')}
                      onPress={() => {
                        const modes = ['cool', 'heat', 'fan', 'auto'];
                        const currIdx = modes.indexOf((state.mode || 'cool').toLowerCase());
                        const nextMode = modes[(currIdx + 1) % modes.length];
                        handleSendIR('Mode', 'mode', { mode: nextMode });
                      }}
                      onLearn={() => openLearnModal('Mode', 'mode')}
                    />

                    <RemoteButton
                      name="Fan Speed"
                      icon={Wind}
                      colorScheme="slate"
                      command={findCmd('Fan Speed')}
                      onPress={() => {
                        const speeds = ['auto', 'low', 'mid', 'high'];
                        const currIdx = speeds.indexOf((state.fanSpeed || 'auto').toLowerCase());
                        const nextSpeed = speeds[(currIdx + 1) % speeds.length];
                        handleSendIR('Fan Speed', 'fan_speed', { fanSpeed: nextSpeed });
                      }}
                      onLearn={() => openLearnModal('Fan Speed', 'fan_speed')}
                    />
                  </div>

                  {/* Remote Rubberized Buttons Row 2: Temperature Rockers */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <RemoteButton
                      name="TEMP +"
                      icon={Plus}
                      colorScheme="teal"
                      command={findCmd('Temp Up')}
                      onPress={() => {
                        const curr = state.targetTemperature ?? state.temperature ?? 24;
                        const next = Math.min(30, curr + 1);
                        handleSendIR('Temp Up', 'temp_up', { temperature: next, targetTemperature: next });
                      }}
                      onLearn={() => openLearnModal('Temp Up', 'temp_up')}
                    />

                    <RemoteButton
                      name="TEMP −"
                      icon={Minus}
                      colorScheme="teal"
                      command={findCmd('Temp Down')}
                      onPress={() => {
                        const curr = state.targetTemperature ?? state.temperature ?? 24;
                        const next = Math.max(16, curr - 1);
                        handleSendIR('Temp Down', 'temp_down', { temperature: next, targetTemperature: next });
                      }}
                      onLearn={() => openLearnModal('Temp Down', 'temp_down')}
                    />
                  </div>

                  {/* Remote Rubberized Buttons Row 3: Swing & Presets */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <RemoteButton
                      name="Swing"
                      icon={RotateCw}
                      colorScheme="slate"
                      command={findCmd('Swing')}
                      onPress={() =>
                        handleSendIR('Swing', 'swing', { swing: !state.swing })
                      }
                      onLearn={() => openLearnModal('Swing', 'swing')}
                    />

                    <RemoteButton
                      name="Turbo"
                      icon={Zap}
                      colorScheme="indigo"
                      command={findCmd('Turbo')}
                      onPress={() =>
                        handleSendIR('Turbo', 'turbo', {
                          fanSpeed: 'turbo',
                          temperature: 18,
                          targetTemperature: 18
                        })
                      }
                      onLearn={() => openLearnModal('Turbo', 'turbo')}
                    />

                    <RemoteButton
                      name="Eco"
                      icon={Flame}
                      colorScheme="slate"
                      command={findCmd('Eco')}
                      onPress={() =>
                        handleSendIR('Eco', 'eco', {
                          temperature: 25,
                          targetTemperature: 25,
                          mode: 'cool'
                        })
                      }
                      onLearn={() => openLearnModal('Eco', 'eco')}
                    />
                  </div>

                  {/* Dedicated AC Timing Packet Transmitter */}
                  <button
                    type="button"
                    onClick={() =>
                      handleSendIR('DAIKIN176 Packet', 'raw_timing', {
                        power: isOn,
                        temperature: state.targetTemperature ?? 24,
                        targetTemperature: state.targetTemperature ?? 24,
                        irTrigger: true,
                        timestamp: Date.now()
                      })
                    }
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#137C77] to-[#243B6B] hover:brightness-110 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all"
                  >
                    <Radio className="w-4 h-4 text-[#a5f3fc]" />
                    <span>Blast Full AC Timing (DAIKIN176 / GPIO 14)</span>
                  </button>
                </>
              )}

              {/* ────────────────────────────────────────────────────────
                  B) SMART TV REAL REMOTE
                 ──────────────────────────────────────────────────────── */}
              {appliance.type === 'tv' && (
                <>
                  {/* TV Remote Top Row: Power, Source, Mute */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <RemoteButton
                      name="IR Power"
                      icon={Power}
                      colorScheme="red"
                      command={findCmd('Power')}
                      onPress={() =>
                        handleSendIR('Power', 'power', {
                          lastCommand: isOn ? 'IR Standby' : 'IR On'
                        })
                      }
                      onLearn={() => openLearnModal('Power', 'power')}
                    />

                    <RemoteButton
                      name="Source"
                      icon={Tv}
                      colorScheme="slate"
                      command={findCmd('Source')}
                      onPress={() => {
                        const list = appliance.features?.sourceList || ['HDMI 1', 'HDMI 2', 'Netflix', 'YouTube'];
                        const currIdx = list.indexOf(state.source || 'HDMI 1');
                        const nextSrc = list[(currIdx + 1) % list.length];
                        handleSendIR('Source', 'source', { source: nextSrc });
                      }}
                      onLearn={() => openLearnModal('Source', 'source')}
                    />

                    <RemoteButton
                      name="Mute"
                      icon={VolumeX}
                      colorScheme="amber"
                      command={findCmd('Mute')}
                      onPress={() =>
                        handleSendIR('Mute', 'mute', { isMuted: !state.isMuted })
                      }
                      onLearn={() => openLearnModal('Mute', 'mute')}
                    />
                  </div>

                  {/* TV Remote D-Pad Navigation Circle */}
                  <div className="p-4 rounded-2xl bg-[#090d16] border border-[#1e293b] flex flex-col items-center justify-center gap-2 shadow-inner">
                    <RemoteButton
                      name=""
                      icon={ChevronUp}
                      colorScheme="slate"
                      className="w-14 h-11"
                      command={findCmd('Up')}
                      onPress={() => handleSendIR('Up', 'nav_up')}
                      onLearn={() => openLearnModal('Up', 'nav_up')}
                    />

                    <div className="flex items-center gap-2">
                      <RemoteButton
                        name=""
                        icon={ChevronLeft}
                        colorScheme="slate"
                        className="w-14 h-11"
                        command={findCmd('Left')}
                        onPress={() => handleSendIR('Left', 'nav_left')}
                        onLearn={() => openLearnModal('Left', 'nav_left')}
                      />

                      <RemoteButton
                        name="OK"
                        colorScheme="indigo"
                        className="w-16 h-12 font-extrabold text-sm"
                        command={findCmd('OK')}
                        onPress={() => handleSendIR('OK', 'select')}
                        onLearn={() => openLearnModal('OK', 'select')}
                      />

                      <RemoteButton
                        name=""
                        icon={ChevronRight}
                        colorScheme="slate"
                        className="w-14 h-11"
                        command={findCmd('Right')}
                        onPress={() => handleSendIR('Right', 'nav_right')}
                        onLearn={() => openLearnModal('Right', 'nav_right')}
                      />
                    </div>

                    <RemoteButton
                      name=""
                      icon={ChevronDown}
                      colorScheme="slate"
                      className="w-14 h-11"
                      command={findCmd('Down')}
                      onPress={() => handleSendIR('Down', 'nav_down')}
                      onLearn={() => openLearnModal('Down', 'nav_down')}
                    />
                  </div>

                  {/* TV Remote Nav Row: Back, Home, Menu */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <RemoteButton
                      name="Back"
                      icon={ArrowLeft}
                      colorScheme="slate"
                      command={findCmd('Back')}
                      onPress={() => handleSendIR('Back', 'back')}
                      onLearn={() => openLearnModal('Back', 'back')}
                    />

                    <RemoteButton
                      name="Home"
                      icon={Home}
                      colorScheme="indigo"
                      command={findCmd('Home')}
                      onPress={() => handleSendIR('Home', 'home')}
                      onLearn={() => openLearnModal('Home', 'home')}
                    />

                    <RemoteButton
                      name="Menu"
                      icon={Menu}
                      colorScheme="slate"
                      command={findCmd('Menu')}
                      onPress={() => handleSendIR('Menu', 'menu')}
                      onLearn={() => openLearnModal('Menu', 'menu')}
                    />
                  </div>

                  {/* TV Remote Rockers: Volume & Channel */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* Volume Rocker */}
                    <div className="p-3 rounded-xl bg-[#090d16] border border-[#1e293b] flex flex-col gap-2">
                      <span className="text-[11px] text-[#94a3b8] uppercase font-bold text-center">
                        VOLUME ({state.volume ?? 25}%)
                      </span>
                      <RemoteButton
                        name="VOL +"
                        icon={Plus}
                        colorScheme="slate"
                        command={findCmd('Volume +')}
                        onPress={() => {
                          const curr = state.volume ?? 25;
                          const next = Math.min(100, curr + 5);
                          handleSendIR('Volume +', 'volume_up', { volume: next, isMuted: false });
                        }}
                        onLearn={() => openLearnModal('Volume +', 'volume_up')}
                      />
                      <RemoteButton
                        name="VOL −"
                        icon={Minus}
                        colorScheme="slate"
                        command={findCmd('Volume -')}
                        onPress={() => {
                          const curr = state.volume ?? 25;
                          const next = Math.max(0, curr - 5);
                          handleSendIR('Volume -', 'volume_down', { volume: next, isMuted: false });
                        }}
                        onLearn={() => openLearnModal('Volume -', 'volume_down')}
                      />
                    </div>

                    {/* Channel Rocker */}
                    <div className="p-3 rounded-xl bg-[#090d16] border border-[#1e293b] flex flex-col gap-2">
                      <span className="text-[11px] text-[#94a3b8] uppercase font-bold text-center">
                        CHANNEL (CH {state.channel || 1})
                      </span>
                      <RemoteButton
                        name="CH +"
                        icon={ChevronUp}
                        colorScheme="slate"
                        command={findCmd('Channel +')}
                        onPress={() => {
                          const curr = state.channel || 1;
                          const next = (curr % 5) + 1;
                          handleSendIR('Channel +', 'ch_up', { channel: next, lastCommand: `Ch ${next}` });
                        }}
                        onLearn={() => openLearnModal('Channel +', 'ch_up')}
                      />
                      <RemoteButton
                        name="CH −"
                        icon={ChevronDown}
                        colorScheme="slate"
                        command={findCmd('Channel -')}
                        onPress={() => {
                          const curr = state.channel || 1;
                          const next = curr === 1 ? 5 : curr - 1;
                          handleSendIR('Channel -', 'ch_down', { channel: next, lastCommand: `Ch ${next}` });
                        }}
                        onLearn={() => openLearnModal('Channel -', 'ch_down')}
                      />
                    </div>
                  </div>

                  {/* 5 Quick Channel Animation Selectors */}
                  <div className="grid grid-cols-5 gap-1.5 pt-1">
                    {[
                      { ch: 1, name: 'Channel 1', label: 'Eyes', color: 'border-cyan-500/40 text-cyan-400' },
                      { ch: 2, name: 'Channel 2', label: 'Anime', color: 'border-rose-500/40 text-rose-400' },
                      { ch: 3, name: 'Channel 3', label: 'EQ HUD', color: 'border-amber-500/40 text-amber-400' },
                      { ch: 4, name: 'Channel 4', label: 'Reactor', color: 'border-emerald-500/40 text-emerald-400' },
                      { ch: 5, name: 'Channel 5', label: 'Helmet', color: 'border-violet-500/40 text-violet-400' }
                    ].map((item) => (
                      <button
                        key={item.ch}
                        type="button"
                        onClick={() => handleSendIR(item.name, `channel_${item.ch}`, { channel: item.ch, lastCommand: `Channel ${item.ch}` })}
                        className={`py-2 px-1 rounded-xl bg-[#090d16] hover:bg-[#1e293b] border ${item.color} text-xs font-bold transition-all text-center flex flex-col items-center gap-0.5 active:scale-95`}
                      >
                        <span className="text-[10px] font-mono font-bold">CH {item.ch}</span>
                        <span className="text-[8px] text-[#94a3b8] truncate w-full">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* IR Learning Hint Footer */}
              <div className="mt-1 p-3 rounded-xl bg-[#1e293b]/70 border border-[#334155] flex items-start gap-2.5 text-[11px] text-[#94a3b8]">
                <Info className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-white">Physical Remote Learning:</strong> Press any button to blast IR. Tap the{' '}
                  <Sparkles className="w-3 h-3 text-[#38bdf8] inline mx-0.5" /> icon on any button to capture and save the exact hexcode from your real remote using ESP32 GPIO 23.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 2: SMART CONTROLS
            - FOR IR APPLIANCES (AC & TV): ONLY the push button operation!
            - FOR NON-IR APPLIANCES: Normal smart controls (fan, fridge, washer, light)
           ======================================================== */}
        {(!isIR || activeTab === 'controls') && (
          <div className="flex flex-col gap-5 animate-in fade-in duration-200">
            {isIR ? (
              /* ========================================================
                 IR APPLIANCES: PHYSICAL PUSH BUTTON CONTROL ONLY
                 ======================================================== */
              <div className="flex flex-col gap-5 p-6 rounded-[22px] bg-[#E2E9F5]/45 border border-[#D5DDEA]">
                {/* Circuit Status Card */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-colors shadow-sm ${
                        isOn
                          ? 'bg-[#137C77] text-white ring-4 ring-[#137C77]/20'
                          : 'bg-white border border-[#D5DDEA] text-[#8A96AB]'
                      }`}
                    >
                      <Zap className="w-7 h-7" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[12px] uppercase font-bold tracking-wider text-[#52607A]">
                        Physical Circuit Current
                      </span>
                      <span className="text-lg sm:text-xl font-bold text-[#14213D] leading-tight">
                        {isOn ? 'Current Flowing (Circuit ON)' : 'Current Cut (Circuit OFF)'}
                      </span>
                      <span className="text-xs text-[#52607A] mt-0.5 font-medium">
                        {isOn
                          ? 'Mains power is supplied to the appliance.'
                          : 'Push button switch is turned off. Electrical current disconnected.'}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 flex-shrink-0 ${
                      isOn
                        ? 'bg-[#137C77]/15 text-[#137C77] border border-[#137C77]/30'
                        : 'bg-[#D5DDEA] text-[#52607A]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isOn ? 'bg-[#137C77] animate-pulse' : 'bg-[#8A96AB]'
                      }`}
                    />
                    {isOn ? 'CIRCUIT LIVE' : 'CUT OFF'}
                  </span>
                </div>

                {/* Tactile Physical Push Button */}
                <button
                  type="button"
                  onClick={handleTogglePower}
                  aria-label={
                    isOn
                      ? 'Press physical push button to cut current'
                      : 'Press physical push button to supply current'
                  }
                  className={`w-full min-h-[54px] px-6 py-4 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-3 transition-all duration-150 shadow-md active:scale-[0.98] ${
                    isOn
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-[#243B6B] hover:bg-[#1b2c52] text-white'
                  }`}
                >
                  <Power className="w-5 h-5" />
                  <span>
                    {isOn
                      ? 'Press Physical Button: Cut Power (Turn OFF)'
                      : 'Press Physical Button: Supply Power (Turn ON)'}
                  </span>
                </button>

                {/* Informative Guidance */}
                <div className="p-4 rounded-xl bg-white border border-[#D5DDEA] flex items-start gap-3 text-xs text-[#52607A] leading-relaxed shadow-sm">
                  <Info className="w-5 h-5 text-[#137C77] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-[#14213D] text-sm">
                      Push Button Only Operation:
                    </p>
                    <p className="mt-1">
                      This smart switch operates like the physical wall socket button or relay. When switched OFF, the electrical current is completely disconnected from the appliance.
                    </p>
                    <p className="mt-1.5 font-semibold text-[#243B6B]">
                      All other operations ({appliance.type === 'ac' ? 'temperature, modes, fan speeds, swing' : 'volume, channels, inputs, D-pad navigation'}) are performed exclusively via the Physical IR Remote.
                    </p>
                  </div>
                </div>

                {/* Direct shortcut to Remote */}
                <button
                  type="button"
                  onClick={() => setActiveTab('remote')}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white border-2 border-[#243B6B] hover:bg-[#243B6B]/5 text-[#243B6B] font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-sm active:scale-95"
                >
                  <Radio className="w-4 h-4 text-[#137C77]" />
                  <span>Open Physical IR Remote for All Operations</span>
                </button>
              </div>
            ) : (
              /* ========================================================
                 NON-IR APPLIANCES (FAN, FRIDGE, WASHER, LIGHT, OVEN)
                 ======================================================== */
              <>
                {/* Power Switch Row */}
                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#E2E9F5]/40 border border-[#D5DDEA]">
                  <div className="flex flex-col">
                    <span className="text-[13px] uppercase font-bold tracking-wider text-[#14213D]">
                      Main Power
                    </span>
                    <span className="text-xs text-[#52607A] font-medium">
                      {isOn ? 'Appliance is running' : 'Appliance is turned off'}
                    </span>
                  </div>

                  {/* Power Toggle Button (Min 48px touch target) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    aria-label="Toggle appliance power"
                    onClick={handleTogglePower}
                    className={`w-16 h-10 min-h-[48px] px-1 rounded-full flex items-center transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[#137C77] ${
                      isOn ? 'bg-[#137C77] justify-end' : 'bg-[#D5DDEA] justify-start'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center transition-transform">
                      <Power className={`w-4 h-4 ${isOn ? 'text-[#137C77]' : 'text-[#8A96AB]'}`} />
                    </div>
                  </button>
                </div>

                {/* Appliance Specific Controls (Dimmed when power is off) */}
                <div
                  className={`flex flex-col gap-6 transition-opacity duration-200 ${
                    isOn ? 'opacity-100' : 'opacity-40 pointer-events-none select-none'
                  }`}
                >
                  {/* Fan Controls */}
                  {appliance.type === 'fan' && (
                    <>
                      <Stepper
                        label="Fan Speed"
                        value={state.speed ?? 65}
                        unit="%"
                        onDecrement={() => {
                          const curr = state.speed ?? 65;
                          onControl(appliance.id, { speed: Math.max(0, curr - 10) });
                        }}
                        onIncrement={() => {
                          const curr = state.speed ?? 65;
                          onControl(appliance.id, { speed: Math.min(100, curr + 10) });
                        }}
                      />

                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Speed Presets
                        </span>
                        <div className="grid grid-cols-3 gap-2.5">
                          {[
                            { label: 'Low', speed: 30 },
                            { label: 'Medium', speed: 65 },
                            { label: 'High', speed: 100 }
                          ].map((preset) => (
                            <Pill
                              key={preset.label}
                              label={preset.label}
                              isSelected={state.preset === preset.label || state.speed === preset.speed}
                              onClick={() =>
                                onControl(appliance.id, { speed: preset.speed, preset: preset.label })
                              }
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Refrigerator Controls */}
                  {(appliance.type === 'refrigerator' || appliance.type === 'fridge') && (
                    <>
                      <Stepper
                        label="Fridge Temperature"
                        value={state.targetFridgeTemp ?? state.fridgeTemp ?? 4.0}
                        unit="°C"
                        onDecrement={() => {
                          const curr = state.targetFridgeTemp ?? state.fridgeTemp ?? 4.0;
                          onControl(appliance.id, {
                            targetFridgeTemp: Number(Math.max(1, curr - 0.5).toFixed(1))
                          });
                        }}
                        onIncrement={() => {
                          const curr = state.targetFridgeTemp ?? state.fridgeTemp ?? 4.0;
                          onControl(appliance.id, {
                            targetFridgeTemp: Number(Math.min(7, curr + 0.5).toFixed(1))
                          });
                        }}
                      />

                      <Stepper
                        label="Freezer Temperature"
                        value={state.targetFreezerTemp ?? state.freezerTemp ?? -18}
                        unit="°C"
                        onDecrement={() => {
                          const curr = state.targetFreezerTemp ?? state.freezerTemp ?? -18;
                          onControl(appliance.id, {
                            targetFreezerTemp: Math.max(-24, curr - 1)
                          });
                        }}
                        onIncrement={() => {
                          const curr = state.targetFreezerTemp ?? state.freezerTemp ?? -18;
                          onControl(appliance.id, {
                            targetFreezerTemp: Math.min(-14, curr + 1)
                          });
                        }}
                      />

                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Cooling Mode
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {[
                            { id: 'optimal', label: 'Normal' },
                            { id: 'super_cool', label: 'Super Cool' },
                            { id: 'eco', label: 'Eco' },
                            { id: 'vacation', label: 'Vacation' }
                          ].map((mode) => (
                            <Pill
                              key={mode.id}
                              label={mode.label}
                              isSelected={(state.coolingMode || 'optimal') === mode.id}
                              onClick={() => onControl(appliance.id, { coolingMode: mode.id })}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Washing Machine Controls */}
                  {(appliance.type === 'washing_machine' || appliance.type === 'washer') && (
                    <>
                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Cycle Status
                        </span>
                        <div className="grid grid-cols-2 gap-2.5">
                          <Pill
                            label="Start Cycle"
                            isSelected={state.status === 'running'}
                            onClick={() => onControl(appliance.id, { status: 'running' })}
                          />
                          <Pill
                            label="Pause / Stop"
                            isSelected={state.status === 'paused' || state.status === 'idle'}
                            onClick={() => onControl(appliance.id, { status: 'paused' })}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Wash Program
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {['Quick 30', 'Cotton Eco', 'Synthetics', 'Delicates', 'Spin & Drain'].map(
                            (prog) => (
                              <Pill
                                key={prog}
                                label={prog}
                                isSelected={(state.program || 'Cotton Eco') === prog}
                                onClick={() => onControl(appliance.id, { program: prog })}
                              />
                            )
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Water Temperature
                        </span>
                        <div className="grid grid-cols-4 gap-2.5">
                          {[
                            { label: 'Cold', val: 20 },
                            { label: '30°C', val: 30 },
                            { label: '40°C', val: 40 },
                            { label: '60°C', val: 60 }
                          ].map((temp) => (
                            <Pill
                              key={temp.label}
                              label={temp.label}
                              isSelected={(state.temp ?? 40) === temp.val}
                              onClick={() => onControl(appliance.id, { temp: temp.val })}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Light Controls */}
                  {appliance.type === 'light' && (
                    <>
                      <Stepper
                        label="Brightness"
                        value={state.brightness ?? 85}
                        unit="%"
                        onDecrement={() => {
                          const curr = state.brightness ?? 85;
                          onControl(appliance.id, { brightness: Math.max(10, curr - 10) });
                        }}
                        onIncrement={() => {
                          const curr = state.brightness ?? 85;
                          onControl(appliance.id, { brightness: Math.min(100, curr + 10) });
                        }}
                      />

                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Colour Tone
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {[
                            { label: 'Warm', temp: 2700 },
                            { label: 'Natural', temp: 4000 },
                            { label: 'Daylight', temp: 5000 },
                            { label: 'Cool', temp: 6500 }
                          ].map((tone) => (
                            <Pill
                              key={tone.label}
                              label={tone.label}
                              isSelected={
                                Math.abs((state.colorTemp || 4000) - tone.temp) < 500
                              }
                              onClick={() => onControl(appliance.id, { colorTemp: tone.temp })}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Oven Controls */}
                  {appliance.type === 'oven' && (
                    <>
                      <Stepper
                        label="Oven Temperature"
                        value={state.temperature ?? 180}
                        unit="°C"
                        onDecrement={() => {
                          const curr = state.temperature ?? 180;
                          onControl(appliance.id, { temperature: Math.max(50, curr - 10) });
                        }}
                        onIncrement={() => {
                          const curr = state.temperature ?? 180;
                          onControl(appliance.id, { temperature: Math.min(260, curr + 10) });
                        }}
                      />

                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] uppercase font-bold tracking-wider text-[#52607A]">
                          Baking Mode
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {['Bake', 'Broil', 'Roast', 'Convection'].map((m) => (
                            <Pill
                              key={m}
                              label={m}
                              isSelected={(state.mode || 'Bake') === m}
                              onClick={() => onControl(appliance.id, { mode: m })}
                            />
                          ))}
                        </div>
                      </div>

                      <Stepper
                        label="Timer"
                        value={state.timerMinutes ?? 30}
                        unit=" min"
                        onDecrement={() => {
                          const curr = state.timerMinutes ?? 30;
                          onControl(appliance.id, { timerMinutes: Math.max(0, curr - 5) });
                        }}
                        onIncrement={() => {
                          const curr = state.timerMinutes ?? 30;
                          onControl(appliance.id, { timerMinutes: Math.min(180, curr + 5) });
                        }}
                      />
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

export default ApplianceControlModal;
