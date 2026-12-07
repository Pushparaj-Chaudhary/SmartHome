import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Radio,
  Power,
  Volume2,
  VolumeX,
  Plus,
  Minus,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Home,
  ArrowLeft,
  Menu,
  Play,
  Pause,
  Snowflake,
  Flame,
  Wind,
  RotateCw,
  Sparkles,
  Info,
  CheckCircle2
} from 'lucide-react';
import RemoteButton from './RemoteButton';
import { getIRCommands, sendIRCommand } from '../../services/api';
import { useSmartHome } from '../../context/SmartHomeContext';

const VirtualRemote = ({ appliance, onClose }) => {
  const { addNotification, setLearningModalData, control } = useSmartHome();
  const [commands, setCommands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastTransmitted, setLastTransmitted] = useState(null);
  const [transmitting, setTransmitting] = useState(false);

  // Track local power state so we can toggle it correctly
  const [irPowerState, setIrPowerState] = useState(
    !!appliance.reportedState?.power
  );

  const isAC = appliance.type === 'ac';
  const isTV = appliance.type === 'tv';

  const loadCommands = async () => {
    try {
      const res = await getIRCommands(appliance.id);
      if (res.data?.data) {
        setCommands(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load IR commands:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCommands();
  }, [appliance.id]);

  // Keep irPowerState in sync if dashboard card state changes
  useEffect(() => {
    setIrPowerState(!!appliance.reportedState?.power);
  }, [appliance.reportedState?.power]);

  const findCmd = (buttonName) => {
    return commands.find(
      (c) => c.buttonName.toLowerCase() === buttonName.toLowerCase()
    );
  };

  const handleSend = async (cmd) => {
    if (!cmd?.id) return;
    setTransmitting(true);
    setLastTransmitted(cmd.buttonName);
    try {
      const btn = cmd.buttonName.toLowerCase();
      const curr = appliance.reportedState || {};
      const isPowerBtn = btn === 'power';
      const newPower = isPowerBtn ? !irPowerState : undefined;

      await sendIRCommand(cmd.id, isPowerBtn ? { power: newPower, action: newPower ? 'on' : 'off' } : {});

      // ── Sync digital state with the outer dashboard card ──────────────
      if (isPowerBtn) {
        setIrPowerState(newPower);
        await control(appliance.id, {
          power: newPower,
          lastCommand: newPower ? 'Power ON' : 'Power OFF'
        }, { wait: false });
        addNotification({
          type: 'info',
          title: `${appliance.name} ${newPower ? 'Powered On' : 'Powered Off'}`,
          message: newPower
            ? 'IR power ON signal sent — dashboard synced.'
            : 'IR power OFF signal sent — dashboard synced.'
        });
      } else if (btn === 'volume +' || btn === 'vol +') {
        const nextVol = Math.min(100, (curr.volume !== undefined ? curr.volume : 25) + 5);
        await control(appliance.id, { power: true, volume: nextVol, isMuted: false, lastCommand: `Vol ${nextVol}` }, { wait: false });
      } else if (btn === 'volume -' || btn === 'vol -') {
        const nextVol = Math.max(0, (curr.volume !== undefined ? curr.volume : 25) - 5);
        await control(appliance.id, { power: true, volume: nextVol, isMuted: false, lastCommand: `Vol ${nextVol}` }, { wait: false });
      } else if (btn === 'mute') {
        await control(appliance.id, { power: true, isMuted: !curr.isMuted, lastCommand: curr.isMuted ? 'Unmute' : 'Mute' }, { wait: false });
      } else if (btn === 'channel +' || btn === 'ch +') {
        const nextCh = ((curr.channel || 1) % 5) + 1;
        await control(appliance.id, { power: true, channel: nextCh, lastCommand: `Ch ${nextCh}` }, { wait: false });
      } else if (btn === 'channel -' || btn === 'ch -') {
        const nextCh = (curr.channel === 1) ? 5 : (curr.channel || 1) - 1;
        await control(appliance.id, { power: true, channel: nextCh, lastCommand: `Ch ${nextCh}` }, { wait: false });
      } else if (btn === 'channel 1' || btn === '1') {
        await control(appliance.id, { power: true, channel: 1, lastCommand: 'Channel 1' }, { wait: false });
      } else if (btn === 'channel 2' || btn === '2') {
        await control(appliance.id, { power: true, channel: 2, lastCommand: 'Channel 2' }, { wait: false });
      } else if (btn === 'channel 3' || btn === '3') {
        await control(appliance.id, { power: true, channel: 3, lastCommand: 'Channel 3' }, { wait: false });
      } else if (btn === 'channel 4' || btn === '4') {
        await control(appliance.id, { power: true, channel: 4, lastCommand: 'Channel 4' }, { wait: false });
      } else if (btn === 'channel 5' || btn === '5') {
        await control(appliance.id, { power: true, channel: 5, lastCommand: 'Channel 5' }, { wait: false });
      } else if (btn === 'source') {
        const list = appliance.features?.sourceList || ['HDMI 1', 'HDMI 2', 'Netflix', 'YouTube'];
        const currIdx = list.indexOf(curr.source || 'HDMI 1');
        const nextSrc = list[(currIdx + 1) % list.length];
        await control(appliance.id, { power: true, source: nextSrc, lastCommand: `Input: ${nextSrc}` }, { wait: false });
      } else if (btn === 'temp +' || btn === 'temp up') {
        const nextTemp = Math.min(30, (curr.temperature || 24) + 1);
        await control(appliance.id, { power: true, temperature: nextTemp }, { wait: false });
      } else if (btn === 'temp -' || btn === 'temp down') {
        const nextTemp = Math.max(16, (curr.temperature || 24) - 1);
        await control(appliance.id, { power: true, temperature: nextTemp }, { wait: false });
      } else if (btn === 'mode') {
        const modes = ['cool', 'heat', 'fan', 'eco'];
        const currIdx = modes.indexOf(curr.mode || 'cool');
        const nextMode = modes[(currIdx + 1) % modes.length];
        await control(appliance.id, { power: true, mode: nextMode }, { wait: false });
      }
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Transmission Failed',
        message: 'Could not transmit IR command via ESP32'
      });
    } finally {
      setTimeout(() => setTransmitting(false), 300);
    }
  };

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

  const content = (
    <div className="fixed inset-0 top-0 left-0 right-0 bottom-0 w-screen h-screen min-h-screen z-[100] overflow-y-auto">
      {/* Full-viewport backdrop overlay */}
      <div
        className="fixed inset-0 top-0 left-0 right-0 bottom-0 w-screen h-screen bg-[#14213D]/70 backdrop-blur-md transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Center alignment wrapper */}
      <div className="flex min-h-full items-center justify-center p-4 sm:p-6">
        {/* Remote Chassis Shell */}
        <div
          className="relative w-full max-w-md bg-[#111726] border-2 border-slate-700/80 rounded-3xl shadow-2xl p-6 overflow-hidden my-8 z-10"
          onClick={(e) => e.stopPropagation()}
        >
        {/* IR Blast LED Emitter at Top */}
        <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800">
          <span
            className={`w-2.5 h-2.5 rounded-full transition-all duration-150 ${
              transmitting
                ? 'bg-rose-500 shadow-[0_0_12px_#f43f5e] scale-125 animate-ping'
                : 'bg-slate-700'
            }`}
          />
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
            {transmitting ? 'TRANSMITTING IR' : 'IR EMITTER'}
          </span>
        </div>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full bg-slate-800/80 hover:bg-slate-700 transition-colors z-20"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title & Appliance info */}
        <div className="text-center mt-4 mb-4">
          <h3 className="text-base font-bold text-white tracking-wide">{appliance.name}</h3>
          <p className="text-xs text-slate-400">
            Virtual {isAC ? 'Climate' : 'Remote'} Controller • Node: {appliance.deviceId}
          </p>
        </div>

        {/* ======================= AC VIRTUAL REMOTE ======================= */}
        {isAC && (
          <div className="space-y-4">
            {/* Virtual LCD Remote Screen */}
            <div className={`p-4 rounded-2xl border shadow-inner font-mono transition-all duration-500 ${
              irPowerState
                ? 'bg-cyan-950/30 border-cyan-800/50 text-cyan-200'
                : 'bg-slate-900/60 border-slate-700/50 text-slate-500'
            }`}>
              <div className="flex items-center justify-between text-xs mb-1 border-b border-cyan-800/30 pb-1">
                {irPowerState ? (
                  <>
                    <span className="text-cyan-400/80 uppercase">{(appliance.reportedState?.mode || 'cool').toUpperCase()} • {(appliance.reportedState?.fanSpeed || 'AUTO').toUpperCase()} FAN</span>
                    <span className="text-cyan-400/80">SWING ON</span>
                  </>
                ) : (
                  <span className="text-slate-500 w-full text-center tracking-widest">— POWERED OFF —</span>
                )}
              </div>
              <div className="flex items-center justify-between py-1">
                <div>
                  <span className={`text-3xl font-extrabold tracking-tighter ${irPowerState ? 'text-white' : 'text-slate-600'}`}>
                    {irPowerState ? (appliance.reportedState?.targetTemperature || 24) : '--'}
                  </span>
                  <span className={`text-xl font-bold ml-1 ${irPowerState ? 'text-cyan-400' : 'text-slate-600'}`}>°C</span>
                </div>
                <div className="text-right text-[11px] text-cyan-300">
                  <p>LAST TX: {lastTransmitted || 'STANDBY'}</p>
                  <p className="text-[10px] text-cyan-400 font-mono">PROTOCOL: DAIKIN176 • 176-BIT</p>
                </div>
              </div>
            </div>

            {/* Power & Temp Controls */}
            <div className="grid grid-cols-3 gap-2">
              <RemoteButton
                name="Power"
                icon={Power}
                colorScheme="red"
                command={findCmd('Power')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Power', 'power')}
              />
              <RemoteButton
                name="Temp +"
                icon={Plus}
                colorScheme="cyan"
                command={findCmd('Temp Up')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Temp Up', 'temp_up')}
              />
              <RemoteButton
                name="Temp -"
                icon={Minus}
                colorScheme="cyan"
                command={findCmd('Temp Down')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Temp Down', 'temp_down')}
              />
            </div>

            {/* Mode & Fan Controls */}
            <div className="grid grid-cols-3 gap-2">
              <RemoteButton
                name="Mode"
                icon={Snowflake}
                colorScheme="slate"
                command={findCmd('Mode')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Mode', 'mode')}
              />
              <RemoteButton
                name="Fan Speed"
                icon={Wind}
                colorScheme="slate"
                command={findCmd('Fan Speed')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Fan Speed', 'fan_speed')}
              />
              <RemoteButton
                name="Swing"
                icon={RotateCw}
                colorScheme="slate"
                command={findCmd('Swing')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Swing', 'swing')}
              />
            </div>
          </div>
        )}

        {/* ======================= TV VIRTUAL REMOTE ======================= */}
        {isTV && (
          <div className="space-y-4">
            {/* Top Row: Power, Source, Mute */}
            <div className="grid grid-cols-3 gap-2">
              <RemoteButton
                name="Power"
                icon={Power}
                colorScheme="red"
                command={findCmd('Power')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Power', 'power')}
              />
              <RemoteButton
                name="Source"
                icon={Radio}
                colorScheme="slate"
                command={findCmd('Source')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Source', 'source')}
              />
              <RemoteButton
                name="Mute"
                icon={VolumeX}
                colorScheme="amber"
                command={findCmd('Mute')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Mute', 'mute')}
              />
            </div>

            {/* Directional Pad (D-Pad) */}
            <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col items-center justify-center space-y-2">
              <RemoteButton
                name=""
                icon={ChevronUp}
                colorScheme="slate"
                className="w-12 h-10"
                command={findCmd('Up')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Up', 'nav_up')}
              />
              <div className="flex items-center gap-2">
                <RemoteButton
                  name=""
                  icon={ChevronLeft}
                  colorScheme="slate"
                  className="w-10 h-10"
                  command={findCmd('Left')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('Left', 'nav_left')}
                />
                <RemoteButton
                  name="OK"
                  colorScheme="indigo"
                  className="w-14 h-10 font-bold"
                  command={findCmd('OK')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('OK', 'select')}
                />
                <RemoteButton
                  name=""
                  icon={ChevronRight}
                  colorScheme="slate"
                  className="w-10 h-10"
                  command={findCmd('Right')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('Right', 'nav_right')}
                />
              </div>
              <RemoteButton
                name=""
                icon={ChevronDown}
                colorScheme="slate"
                className="w-12 h-10"
                command={findCmd('Down')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Down', 'nav_down')}
              />
            </div>

            {/* Nav Row: Back, Home, Menu */}
            <div className="grid grid-cols-3 gap-2">
              <RemoteButton
                name="Back"
                icon={ArrowLeft}
                colorScheme="slate"
                command={findCmd('Back')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Back', 'back')}
              />
              <RemoteButton
                name="Home"
                icon={Home}
                colorScheme="indigo"
                command={findCmd('Home')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Home', 'home')}
              />
              <RemoteButton
                name="Menu"
                icon={Menu}
                colorScheme="slate"
                command={findCmd('Menu')}
                onPress={handleSend}
                onLearn={() => openLearnModal('Menu', 'menu')}
              />
            </div>

            {/* Volume & Channel Rockers */}
            <div className="grid grid-cols-2 gap-3">
              {/* Volume Column */}
              <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                <span className="text-[10px] text-slate-400 uppercase font-semibold text-center block">
                  VOLUME
                </span>
                <RemoteButton
                  name="VOL +"
                  icon={Plus}
                  colorScheme="slate"
                  command={findCmd('Volume +')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('Volume +', 'volume_up')}
                />
                <RemoteButton
                  name="VOL -"
                  icon={Minus}
                  colorScheme="slate"
                  command={findCmd('Volume -')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('Volume -', 'volume_down')}
                />
              </div>

              {/* Channel Column */}
              <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                <span className="text-[10px] text-slate-400 uppercase font-semibold text-center block">
                  CHANNEL
                </span>
                <RemoteButton
                  name="CH +"
                  icon={ChevronUp}
                  colorScheme="slate"
                  command={findCmd('Channel +')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('Channel +', 'ch_up')}
                />
                <RemoteButton
                  name="CH -"
                  icon={ChevronDown}
                  colorScheme="slate"
                  command={findCmd('Channel -')}
                  onPress={handleSend}
                  onLearn={() => openLearnModal('Channel -', 'ch_down')}
                />
              </div>
            </div>

            {/* 5 Quick Channel Animation Selectors */}
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => handleSend(findCmd('Channel 1'))}
                className="py-2 px-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-400 text-xs font-bold transition-all text-center flex flex-col items-center gap-0.5 active:scale-95"
                title="Channel 1: Vector-style Animated Robot Eyes"
              >
                <span className="text-[10px] text-cyan-400 font-mono font-bold">CH 1</span>
                <span className="text-[8px] text-slate-400 truncate w-full">Eyes</span>
              </button>

              <button
                type="button"
                onClick={() => handleSend(findCmd('Channel 2'))}
                className="py-2 px-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-rose-500/50 text-slate-300 hover:text-rose-400 text-xs font-bold transition-all text-center flex flex-col items-center gap-0.5 active:scale-95"
                title="Channel 2: Rathidama Romantic Anime Animation"
              >
                <span className="text-[10px] text-rose-400 font-mono font-bold">CH 2</span>
                <span className="text-[8px] text-slate-400 truncate w-full">Anime</span>
              </button>

              <button
                type="button"
                onClick={() => handleSend(findCmd('Channel 3'))}
                className="py-2 px-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 text-slate-300 hover:text-amber-400 text-xs font-bold transition-all text-center flex flex-col items-center gap-0.5 active:scale-95"
                title="Channel 3: Futuristic Sci-Fi Audio EQ HUD"
              >
                <span className="text-[10px] text-amber-400 font-mono font-bold">CH 3</span>
                <span className="text-[8px] text-slate-400 truncate w-full">EQ HUD</span>
              </button>

              <button
                type="button"
                onClick={() => handleSend(findCmd('Channel 4'))}
                className="py-2 px-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/50 text-slate-300 hover:text-emerald-400 text-xs font-bold transition-all text-center flex flex-col items-center gap-0.5 active:scale-95"
                title="Channel 4: Arc-Reactor HUD + Typewriter Boot Text"
              >
                <span className="text-[10px] text-emerald-400 font-mono font-bold">CH 4</span>
                <span className="text-[8px] text-slate-400 truncate w-full">Reactor</span>
              </button>

              <button
                type="button"
                onClick={() => handleSend(findCmd('Channel 5'))}
                className="py-2 px-0.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-violet-500/50 text-slate-300 hover:text-violet-400 text-xs font-bold transition-all text-center flex flex-col items-center gap-0.5 active:scale-95"
                title="Channel 5: Armored Helmet Faceplate Opening HUD"
              >
                <span className="text-[10px] text-violet-400 font-mono font-bold">CH 5</span>
                <span className="text-[8px] text-slate-400 truncate w-full">Helmet</span>
              </button>
            </div>
          </div>
        )}

        {/* Learning Hint Banner */}
        <div className="mt-5 p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-start gap-2.5 text-[11px] text-slate-400">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <p>
            <strong className="text-slate-200">IR Remote Learning:</strong> Click any orange dot to capture IR hexcode. Hover or tap the{' '}
            <Sparkles className="w-3 h-3 text-cyan-400 inline mx-0.5" /> icon on any button (or long-press) to view, test, or re-learn its hexcode.
          </p>
        </div>
      </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

export default VirtualRemote;
