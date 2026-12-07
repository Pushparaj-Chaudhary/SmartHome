import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Radio,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Send,
  X,
  Cpu
} from 'lucide-react';
import { startIRLearning, sendIRCommand } from '../../services/api';
import { initSocket } from '../../services/socket';
import { useSmartHome } from '../../context/SmartHomeContext';

const LearningModeModal = ({ data, onClose }) => {
  const { addNotification } = useSmartHome();
  const [step, setStep] = useState('listening'); // 'listening', 'listening_off', 'success', 'error'
  const [countdown, setCountdown] = useState(15);
  const [capturedCommand, setCapturedCommand] = useState(null);
  const [isBlasting, setIsBlasting] = useState(false);
  const [blastTarget, setBlastTarget] = useState('on'); // 'on' or 'off'

  const { applianceId, applianceName, buttonName, buttonType, onComplete } = data;
  const isPowerButton = buttonType === 'power' || buttonName?.toLowerCase().includes('power');

  useEffect(() => {
    let timer;
    if ((step === 'listening' || step === 'listening_off') && countdown > 0) {
      timer = setInterval(() => setCountdown((c) => c - 1), 1000);
    } else if (countdown === 0 && (step === 'listening' || step === 'listening_off')) {
      setStep('error');
    }
    return () => clearInterval(timer);
  }, [step, countdown]);

  useEffect(() => {
    // Initiate learning via backend
    startIRLearning(applianceId, { buttonName, buttonType }).catch((err) => {
      console.error('Learning request error:', err);
    });

    // Listen on Socket.IO for captured signal
    const socket = initSocket();

    const handleLearned = (payload) => {
      const cmd = payload?.command || (payload?.data ? payload : null);
      if (cmd && payload?.success !== false) {
        setCapturedCommand(cmd);
        setStep('success');
        if (onComplete) onComplete();
      } else if (payload?.success === false) {
        setStep('error');
      }
    };

    socket.on('ir:learned', handleLearned);
    socket.on('ir:captured', handleLearned);

    return () => {
      socket.off('ir:learned', handleLearned);
      socket.off('ir:captured', handleLearned);
    };
  }, [applianceId, buttonName, buttonType, onComplete]);

  const handleLearnOffCode = () => {
    setStep('listening_off');
    setCountdown(15);
    startIRLearning(applianceId, { buttonName: 'Power Off', buttonType: 'power_off' }).catch((err) => {
      console.error('Learning Power Off request error:', err);
    });
  };

  const handleTestBlast = async (powerAction = 'on') => {
    if (!capturedCommand?.id) return;
    setIsBlasting(true);
    setBlastTarget(powerAction);
    try {
      const res = await sendIRCommand(capturedCommand.id, {
        power: powerAction === 'on',
        action: powerAction
      });
      if (res.data?.success) {
        addNotification({
          type: 'success',
          title: 'IR Blast Confirmed',
          message: `Command "${buttonName}" (${powerAction.toUpperCase()}) successfully transmitted via ESP32 IR LED.`
        });
      } else {
        addNotification({
          type: 'error',
          title: 'Test Blast Failed',
          message: res.data?.message || 'ESP32 transmitter did not acknowledge'
        });
      }
    } catch (err) {
      addNotification({
        type: 'error',
        title: 'Test Blast Failed',
        message: 'ESP32 transmitter did not acknowledge'
      });
    } finally {
      setTimeout(() => setIsBlasting(false), 500);
    }
  };

  const handleRetry = () => {
    if (step === 'listening_off') {
      handleLearnOffCode();
    } else {
      setStep('listening');
      setCountdown(15);
      startIRLearning(applianceId, { buttonName, buttonType });
    }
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
        <div
          className="relative w-full max-w-lg bg-[#111726] border border-cyan-500/40 rounded-3xl shadow-2xl p-6 sm:p-8 overflow-hidden my-8 z-10"
          onClick={(e) => e.stopPropagation()}
        >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full bg-slate-800/80 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* STEP 1: LISTENING RADAR (ON or GENERAL) */}
        {step === 'listening' && (
          <div className="text-center space-y-6">
            {/* Animated Radar Pulse */}
            <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-cyan-500/20 animate-radar" />
              <div className="absolute inset-2 rounded-full bg-cyan-500/30 animate-ping opacity-60" />
              <div className="relative w-20 h-20 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center shadow-glow-cyan">
                <Radio className="w-9 h-9 text-white animate-pulse" />
              </div>
            </div>

            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-cyan-950 border border-cyan-700/60 text-cyan-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Listening for IR Signal ({countdown}s)
              </span>
              <h3 className="text-xl font-bold text-white">
                Press "{buttonName}" on Your Remote
              </h3>
              <p className="text-sm text-slate-300 max-w-sm mx-auto mt-2 leading-relaxed">
                Aim your original remote control directly at the{' '}
                <strong className="text-cyan-400">ESP32 IR Receiver (GPIO 14)</strong> and press the
                button once firmly.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 flex items-center justify-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-400 animate-pulse" />
              <span>Target Appliance: {applianceName || 'Smart Device'}</span>
            </div>
          </div>
        )}

        {/* STEP 1B: LISTENING FOR SEPARATE POWER OFF FRAME */}
        {step === 'listening_off' && (
          <div className="text-center space-y-6">
            <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-rose-500/20 animate-radar" />
              <div className="absolute inset-2 rounded-full bg-rose-500/30 animate-ping opacity-60" />
              <div className="relative w-20 h-20 rounded-full bg-gradient-to-tr from-rose-500 to-amber-600 flex items-center justify-center shadow-glow-amber">
                <Radio className="w-9 h-9 text-white animate-pulse" />
              </div>
            </div>

            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-rose-950 border border-rose-700/60 text-rose-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Step 2: Listening for Power OFF Code ({countdown}s)
              </span>
              <h3 className="text-xl font-bold text-white">
                Press Power to Turn OFF
              </h3>
              <p className="text-sm text-slate-300 max-w-sm mx-auto mt-2 leading-relaxed">
                Ensure your AC is running, aim the remote at the{' '}
                <strong className="text-rose-400">ESP32 IR Receiver</strong>, and press the Power button to capture the remote's discrete OFF state frame.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 flex items-center justify-center gap-2">
              <Cpu className="w-4 h-4 text-rose-400 animate-pulse" />
              <span>Capturing: Separate Power OFF IR Frame</span>
            </div>
          </div>
        )}

        {/* STEP 2: CAPTURE SUCCESS */}
        {step === 'success' && (
          <div className="text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shadow-glow-emerald">
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
            </div>

            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-950 border border-emerald-700/60 text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-1">
                Signal Captured & Decoded!
              </span>
              <h3 className="text-lg font-bold text-white">
                "{buttonName}" Learned Successfully
              </h3>
            </div>

            {/* Signal Details Card */}
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 text-left font-mono space-y-1.5 text-xs">
              <div className="flex justify-between border-b border-slate-800 pb-1">
                <span className="text-slate-400">IR Protocol:</span>
                <span className="text-cyan-400 font-semibold">{capturedCommand?.protocol || 'NEC'}</span>
              </div>
              <div className="flex justify-between border-b border-slate-800 pb-1">
                <span className="text-slate-400">
                  {capturedCommand?.protocol === 'RAW' ? 'Pulse Count:' : 'Bit Length:'}
                </span>
                <span className="text-slate-200">
                  {capturedCommand?.protocol === 'RAW'
                    ? `${capturedCommand?.rawTimings?.length || capturedCommand?.bits || 0} timings`
                    : `${capturedCommand?.bits || 32} bits`}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-800 pb-1">
                <span className="text-slate-400">
                  {capturedCommand?.protocol === 'RAW' ? 'Sample Hash:' : 'Hex Code:'}
                </span>
                <span className="text-emerald-400 font-bold truncate max-w-[200px]">
                  {capturedCommand?.data || '0x0'}
                </span>
              </div>
              {capturedCommand?.acState && (
                <div className="flex justify-between pt-0.5">
                  <span className="text-slate-400">AC State:</span>
                  <span className="text-cyan-300 font-semibold truncate max-w-[200px]" title={capturedCommand.acState}>
                    AC state ({capturedCommand?.stateBytes || capturedCommand.acState.length / 2} bytes)
                  </span>
                </div>
              )}
              {isPowerButton && (
                <div className="flex justify-between pt-1 border-t border-slate-800 text-[11px]">
                  <span className="text-slate-400">Discrete OFF Code:</span>
                  <span className={capturedCommand?.powerOff ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
                    {capturedCommand?.powerOff ? 'Learned' : 'Derived via Library Checksum'}
                  </span>
                </div>
              )}
            </div>

            {/* Step to Learn/Re-learn Separate OFF code for Power Button */}
            {isPowerButton && (
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700/60 text-left">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-200">AC Remote Power OFF Frame</p>
                  <span className={`text-[11px] font-semibold ${capturedCommand?.powerOff ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {capturedCommand?.powerOff ? '✓ Saved' : 'Not Learned Yet'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  {capturedCommand?.powerOff
                    ? 'A separate OFF frame is saved. If you want to re-record or update the OFF signal, click below:'
                    : 'Daikin remotes send distinct frames for ON and OFF. If your AC does not respond to OFF, capture the remote\'s separate OFF frame:'}
                </p>
                <button
                  onClick={handleLearnOffCode}
                  className="mt-2 w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-300 text-xs font-semibold transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{capturedCommand?.powerOff ? 'Re-learn OFF Code Step' : 'Learn OFF Code Step'}</span>
                </button>
              </div>
            )}

            {/* UNKNOWN Protocol Warning for AC appliances */}
            {(applianceId?.includes('ac') || applianceName?.toLowerCase().includes('ac')) &&
              (!capturedCommand?.protocol || capturedCommand?.protocol === 'UNKNOWN') && (
                <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-300 text-xs text-left flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <div>
                    <p className="font-semibold text-amber-200">Unknown AC Protocol Detected</p>
                    <p className="mt-0.5 text-[11px] text-amber-300/80 leading-relaxed">
                      AC remotes transmit full multi-byte frames. Move remote 5–10 cm from receiver (GPIO 14) and press once firmly.
                    </p>
                    <button
                      onClick={handleRetry}
                      className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-semibold transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retry Capture
                    </button>
                  </div>
                </div>
              )}

            {/* Test Blast Action & Finish */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleTestBlast('on')}
                  disabled={isBlasting}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-all active:scale-95"
                >
                  <Send className={`w-3.5 h-3.5 text-emerald-400 ${isBlasting && blastTarget === 'on' ? 'animate-bounce' : ''}`} />
                  <span>{isBlasting && blastTarget === 'on' ? 'Blasting...' : 'Blast ON'}</span>
                </button>

                {isPowerButton && (
                  <button
                    onClick={() => handleTestBlast('off')}
                    disabled={isBlasting}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-all active:scale-95"
                  >
                    <Send className={`w-3.5 h-3.5 text-rose-400 ${isBlasting && blastTarget === 'off' ? 'animate-bounce' : ''}`} />
                    <span>{isBlasting && blastTarget === 'off' ? 'Blasting...' : 'Blast OFF'}</span>
                  </button>
                )}

                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-xs shadow-glow-cyan transition-all"
                >
                  Save & Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: TIMEOUT OR ERROR */}
        {step === 'error' && (
          <div className="text-center space-y-6">
            <div className="w-20 h-20 mx-auto rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center">
              <AlertTriangle className="w-10 h-10 text-rose-400" />
            </div>

            <div>
              <h3 className="text-xl font-bold text-white">No IR Signal Detected</h3>
              <p className="text-sm text-slate-300 max-w-sm mx-auto mt-2">
                The ESP32 receiver timed out waiting for an infrared pulse. Make sure the remote is
                within 1 meter and pointed at the sensor.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={onClose}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleRetry}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold shadow-glow-cyan transition-all"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

export default LearningModeModal;
