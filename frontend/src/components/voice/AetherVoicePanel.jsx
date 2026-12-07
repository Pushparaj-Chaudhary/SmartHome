import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Loader2,
  Volume2,
  VolumeX,
  Send,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Wifi,
  WifiOff,
  Radio,
  X,
  Sliders
} from 'lucide-react';
import { useAether } from '../../context/AetherVoiceContext';

const CARD = 'bg-white border border-[#D5DDEA] rounded-[22px] shadow-sm';
const LABEL = 'text-[11px] uppercase font-bold tracking-widest text-[#52607A]';

const QUICK = [
  'Turn on the light',
  'Turn off the fan',
  'What is the temperature?',
  'What is the humidity?',
  'What is running?',
  'Is the ESP32 connected?'
];

const STATUS_TEXT = {
  idle: 'Tap the microphone to talk',
  listening: 'Listening…',
  processing: 'Thinking…',
  speaking: 'Speaking…'
};

const Switch = ({ checked, onChange, label, id }) => (
  <button
    type="button"
    role="switch"
    id={id}
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative w-12 h-7 rounded-full border transition-colors shrink-0 ${checked ? 'bg-[#137C77] border-[#137C77]' : 'bg-[#E2E9F5] border-[#BFC9DA]'}`}
  >
    <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
  </button>
);

const Segmented = ({ value, options, onChange, label }) => (
  <div role="group" aria-label={label} className="inline-flex p-1 rounded-xl bg-[#E2E9F5] border border-[#D5DDEA] w-full">
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        disabled={o.disabled}
        onClick={() => onChange(o.id)}
        aria-pressed={value === o.id}
        className={`flex-1 min-h-[40px] px-3 rounded-lg text-sm font-bold transition-all disabled:opacity-40 ${value === o.id ? 'bg-white text-[#243B6B] shadow-sm' : 'text-[#52607A] hover:text-[#14213D]'}`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

const Notice = ({ tone = 'amber', icon: Icon = AlertTriangle, title, children, onClose }) => {
  const tones = {
    amber: 'bg-amber-50 border-amber-200 text-amber-900 [&_.ico]:bg-amber-100 [&_.ico]:text-amber-700 [&_p]:text-amber-700',
    red: 'bg-rose-50 border-rose-200 text-rose-900 [&_.ico]:bg-rose-100 [&_.ico]:text-rose-700 [&_p]:text-rose-700',
    blue: 'bg-[#E2E9F5]/60 border-[#D5DDEA] text-[#14213D] [&_.ico]:bg-white [&_.ico]:text-[#243B6B] [&_p]:text-[#52607A]'
  };
  return (
    <div role="status" className={`border rounded-[18px] p-4 flex items-start gap-3.5 shadow-sm ${tones[tone]}`}>
      <div className="ico w-9 h-9 rounded-xl flex items-center justify-center shrink-0"><Icon className="w-5 h-5" /></div>
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-bold">{title}</h4>
        <p className="text-xs mt-0.5 leading-relaxed">{children}</p>
      </div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="p-1.5 rounded-lg hover:bg-black/5"><X className="w-4 h-4" /></button>
      )}
    </div>
  );
};

const Equalizer = () => (
  <div className="flex items-end gap-1 h-8" aria-hidden="true">
    {[0.5, 1, 0.7, 0.9, 0.55].map((h, i) => (
      <span
        key={i}
        className="w-1.5 rounded-full bg-white motion-safe:animate-pulse"
        style={{ height: `${h * 100}%`, animationDelay: `${i * 120}ms`, animationDuration: '700ms' }}
      />
    ))}
  </div>
);

const MicButton = ({ status, armed, awaitingWake, level, onClick, disabled }) => {
  const color = status === 'listening' ? 'bg-[#137C77]' : status === 'processing' ? 'bg-amber-500' : 'bg-[#243B6B]';
  const scale = 1 + Math.min(1, level) * 0.45;
  const label = status === 'listening' ? 'Stop listening' : status === 'speaking' ? 'Stop speaking' : status === 'processing' ? 'Processing' : 'Start talking to Edith';
  return (
    <div className="relative w-44 h-44 flex items-center justify-center">
      {status === 'listening' && (
        <>
          <span className="absolute inset-0 rounded-full bg-[#137C77]/15 transition-transform duration-100" style={{ transform: `scale(${scale})` }} aria-hidden="true" />
          <span className="absolute inset-4 rounded-full bg-[#137C77]/20 transition-transform duration-100" style={{ transform: `scale(${1 + Math.min(1, level) * 0.25})` }} aria-hidden="true" />
        </>
      )}
      {status === 'idle' && armed && <span className="absolute inset-3 rounded-full bg-[#137C77]/20 motion-safe:animate-ping" aria-hidden="true" />}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || status === 'processing'}
        aria-label={label}
        className={`relative z-10 w-32 h-32 rounded-full ${color} text-white shadow-lg flex items-center justify-center transition-all active:scale-95 hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#243B6B]/30 disabled:opacity-60`}
      >
        {status === 'processing' ? <Loader2 className="w-12 h-12 animate-spin" /> : status === 'speaking' ? <Equalizer /> : <Mic className="w-12 h-12" />}
      </button>
      {awaitingWake && status === 'listening' && (
        <span className="absolute -bottom-1 px-2.5 py-1 rounded-full bg-white border border-[#D5DDEA] text-[11px] font-bold text-[#137C77] shadow-sm">Wake word on</span>
      )}
    </div>
  );
};

const resultChip = (status) => {
  switch (status) {
    case 'ok': return { text: 'Confirmed by ESP32', cls: 'bg-[#137C77]/10 text-[#137C77] border-[#137C77]/30', Icon: CheckCircle2 };
    case 'partial': return { text: 'Partly confirmed', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: AlertTriangle };
    case 'failed': return { text: 'Not done', cls: 'bg-rose-50 text-rose-700 border-rose-200', Icon: XCircle };
    case 'needs_confirmation': return { text: 'Waiting for your answer', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: ShieldCheck };
    case 'cancelled': return { text: 'Cancelled', cls: 'bg-[#E2E9F5] text-[#52607A] border-[#D5DDEA]', Icon: XCircle };
    default: return null;
  }
};

const AetherVoicePanel = () => {
  const a = useAether();
  const [text, setText] = useState('');
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [a?.history?.length]);

  if (!a) return null;
  const { settings, status, armed, awaitingWake, level, transcript, heard, response, history, error, caps, micSupport } = a;

  const asr = caps?.asr;
  const tts = caps?.tts;
  const esp = caps?.esp;
  const voiceKey = `en-${settings.gender}`;
  const offlineVoiceReady = Boolean(tts?.voices?.[voiceKey]?.installed);
  const needsConfirm = response?.status === 'needs_confirmation' && status !== 'processing';
  const statusLine = armed && status === 'listening' && awaitingWake ? 'Say “Hey Edith”' : (settings.wake && !armed && status === 'idle' ? 'Wake word is on. Tap the microphone to start.' : STATUS_TEXT[status]);

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    a.sendText(text);
    setText('');
  };

  return (
    <div className="space-y-5">
      {!micSupport.secure && (
        <Notice tone="amber" title="Microphone needs a secure page">
          This page is not on HTTPS or localhost, so the browser blocks the microphone. Typed commands still work. To talk to Edith from a phone, open the dashboard over HTTPS (see docs/VOICE_ASSISTANT.md).
        </Notice>
      )}
      {caps && asr && !asr.available && (
        <Notice tone="amber" title="Offline speech recognition is not ready">
          {asr.reason} Typed commands still work.
        </Notice>
      )}
      {caps && tts && !tts.available && (
        <Notice tone="blue" icon={Volume2} title="Using browser voices">
          Offline voices are not installed, so Edith will use your device&apos;s own voices. Which voices exist depends on the operating system and browser.
        </Notice>
      )}
      {error && <Notice tone="red" title={error.title} onClose={a.dismissError}>{error.message}</Notice>}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Left: conversation */}
        <div className="lg:col-span-3 space-y-5">
          <section className={`${CARD} p-6 flex flex-col items-center text-center`} aria-label="Talk to Edith">
            <MicButton status={status} armed={armed} awaitingWake={awaitingWake} level={level} onClick={a.toggleListening} disabled={!micSupport.ok && !armed} />
            <p className="mt-2 text-base font-bold text-[#14213D]" aria-live="polite">{statusLine}</p>
            <p className="text-xs text-[#52607A] mt-1">
              {settings.wake ? 'Hands-free works while this page stays open and your screen is on.' : 'Say a command, then pause. Edith answers out loud.'}
            </p>

            <div className="w-full mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
              <div className="rounded-2xl border border-[#D5DDEA] bg-[#E9EEF5]/60 p-4 min-h-[88px]">
                <div className={LABEL}>You said</div>
                <p className="mt-1.5 text-[15px] font-semibold text-[#14213D] break-words" aria-live="polite">{transcript || <span className="text-[#8A96AB] font-normal">Nothing yet</span>}</p>
                {heard && <p className="mt-1 text-[12px] text-amber-700 font-medium">{heard}</p>}
              </div>
              <div className="rounded-2xl border border-[#D5DDEA] bg-white p-4 min-h-[88px]">
                <div className={LABEL}>Edith</div>
                <p className="mt-1.5 text-[15px] font-semibold text-[#243B6B] break-words" aria-live="polite">{response?.text || <span className="text-[#8A96AB] font-normal">Waiting for your command</span>}</p>
                {response && (() => {
                  const chip = resultChip(response.status);
                  return chip ? <span className={`mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-bold ${chip.cls}`}><chip.Icon className="w-3 h-3" />{chip.text}</span> : null;
                })()}
              </div>
            </div>

            {needsConfirm && (
              <div className="w-full mt-4 flex gap-3" role="group" aria-label="Confirm the action">
                <button type="button" onClick={() => a.sendText('yes')} className="flex-1 min-h-[48px] rounded-xl bg-[#243B6B] text-white font-bold text-sm hover:brightness-110 active:scale-95 transition-all">Yes, do it</button>
                <button type="button" onClick={() => a.sendText('no')} className="flex-1 min-h-[48px] rounded-xl bg-white border border-[#D5DDEA] text-[#14213D] font-bold text-sm hover:bg-[#E2E9F5] active:scale-95 transition-all">No, cancel</button>
              </div>
            )}
          </section>

          <section className={`${CARD} p-5`} aria-label="Type a command">
            <form onSubmit={submit} className="flex gap-2.5">
              <label htmlFor="edith-text" className="sr-only">Type a command for Edith</label>
              <input
                id="edith-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={300}
                placeholder="Or type a command, e.g. “turn on the living room light”"
                className="flex-1 min-h-[48px] px-4 rounded-xl border border-[#D5DDEA] bg-white text-sm text-[#14213D] placeholder:text-[#8A96AB] focus:outline-none focus:ring-2 focus:ring-[#243B6B]/30"
              />
              <button type="submit" disabled={!text.trim() || status === 'processing'} aria-label="Send command" className="min-w-[48px] min-h-[48px] px-4 rounded-xl bg-[#243B6B] text-white font-bold disabled:opacity-40 hover:brightness-110 active:scale-95 transition-all flex items-center justify-center">
                <Send className="w-4 h-4" />
              </button>
            </form>
            <div className="flex flex-wrap gap-2 mt-3">
              {QUICK.map((q) => (
                <button key={q} type="button" onClick={() => a.sendText(q)} disabled={status === 'processing'} className="px-3 py-1.5 rounded-full bg-[#E2E9F5] border border-[#D5DDEA] text-xs font-bold text-[#243B6B] hover:bg-[#d6e0f2] disabled:opacity-50 transition-colors">
                  {q}
                </button>
              ))}
            </div>
          </section>

          <section className={`${CARD} p-5`} aria-label="Conversation history">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#14213D]">Conversation</h3>
              {history.length > 0 && (
                <button type="button" onClick={a.clearHistory} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52607A] hover:text-[#14213D]"><Trash2 className="w-3.5 h-3.5" />Clear</button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="text-sm text-[#8A96AB] py-4">Your conversation with EDITH will appear here.</p>
            ) : (
              <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {history.map((h) => {
                  const chip = h.role === 'aether' ? resultChip(h.status) : null;
                  return (
                    <li key={h.id} className={`flex ${h.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${h.role === 'user' ? 'bg-[#243B6B] text-white rounded-br-md' : 'bg-[#E2E9F5]/70 border border-[#D5DDEA] text-[#14213D] rounded-bl-md'}`}>
                        <p className="break-words">{h.text}</p>
                        <div className={`mt-1 flex items-center gap-2 text-[10px] ${h.role === 'user' ? 'text-white/70' : 'text-[#8A96AB]'}`}>
                          <span>{new Date(h.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {h.role === 'user' && <span>{h.via === 'voice' ? 'voice' : 'typed'}</span>}
                          {chip && <span className="inline-flex items-center gap-1 font-bold"><chip.Icon className="w-3 h-3" />{chip.text}</span>}
                        </div>
                      </div>
                    </li>
                  );
                })}
                <div ref={endRef} />
              </ul>
            )}
          </section>
        </div>

        {/* Right: settings and system status */}
        <div className="lg:col-span-2 space-y-5">
          <section className={`${CARD} p-5 space-y-5`} aria-label="Assistant settings">
            <h3 className="text-sm font-bold text-[#14213D] flex items-center gap-2"><Sliders className="w-4 h-4 text-[#243B6B]" />Voice settings</h3>

            <div>
              <div className={LABEL}>Edith&apos;s voice</div>
              <div className="mt-1.5">
                <Segmented
                  label="Voice"
                  value={settings.gender}
                  onChange={(v) => a.updateSettings({ gender: v })}
                  options={[{ id: 'female', label: 'Female' }, { id: 'male', label: 'Male' }]}
                />
              </div>
              {settings.engine === 'offline' && tts?.available && !offlineVoiceReady && (
                <p className="text-[11px] text-amber-700 mt-1.5">This offline voice is not installed, so another one will be used.</p>
              )}
            </div>

            <div>
              <div className={LABEL}>Speech output</div>
              <div className="mt-1.5">
                <Segmented
                  label="Speech engine"
                  value={settings.engine}
                  onChange={(v) => a.updateSettings({ engine: v })}
                  options={[{ id: 'offline', label: 'Offline voices' }, { id: 'browser', label: 'Browser voices' }]}
                />
              </div>
              <p className="text-[11px] text-[#52607A] mt-1.5">Browser voices depend on your operating system and browser.</p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="edith-volume" className={LABEL}>Volume</label>
                <span className="text-sm font-bold text-[#14213D] tabular-nums">{Math.round(settings.volume * 100)}%</span>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <button type="button" onClick={() => a.updateSettings({ muted: !settings.muted })} aria-pressed={settings.muted} aria-label={settings.muted ? 'Unmute Edith' : 'Mute Edith'} className={`w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center transition-colors ${settings.muted ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-white border-[#D5DDEA] text-[#243B6B] hover:bg-[#E2E9F5]'}`}>
                  {settings.muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input
                  id="edith-volume"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.volume}
                  onChange={(e) => a.updateSettings({ volume: Number(e.target.value) })}
                  disabled={settings.muted}
                  className="w-full accent-[#243B6B] disabled:opacity-40"
                />
              </div>
              <button type="button" onClick={a.testVoice} disabled={status !== 'idle' && status !== 'listening'} className="mt-3 text-xs font-bold text-[#243B6B] hover:underline disabled:opacity-40">Test voice</button>
            </div>

            <div className="flex items-start justify-between gap-4 pt-4 border-t border-[#D5DDEA]">
              <div>
                <label htmlFor="edith-wake" className="text-sm font-bold text-[#14213D] flex items-center gap-2"><Radio className="w-4 h-4 text-[#137C77]" />“Hey Edith” wake word</label>
                <p className="text-[11px] text-[#52607A] mt-1 leading-relaxed">Keeps the microphone on and listens for the name. It works only while this page is open and the screen is on, because browsers pause pages in the background. Audio is processed on your laptop and never leaves your network.</p>
              </div>
              <Switch id="edith-wake" checked={settings.wake} onChange={a.setWake} label="Enable the Hey Edith wake word" />
            </div>
          </section>

          <section className={`${CARD} p-5 space-y-3`} aria-label="System status">
            <h3 className="text-sm font-bold text-[#14213D] flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#243B6B]" />System</h3>
            <StatusRow ok={asr?.available} label="Offline speech recognition" detail={asr ? (asr.available ? `Whisper ${asr.modelId}` : 'Not ready') : 'Checking…'} />
            <StatusRow ok={tts?.available} label="Offline voices" detail={tts ? (tts.available ? Object.entries(tts.voices).filter(([, v]) => v.installed).map(([k]) => k).join(', ') : 'Using browser voices') : 'Checking…'} warn />
            <StatusRow ok={esp?.isOnline} label="ESP32" detail={esp ? (esp.isOnline ? `Connected (${esp.via})` : 'Disconnected: Edith cannot run commands') : 'Checking…'} icon={esp?.isOnline ? Wifi : WifiOff} />
            <StatusRow ok={micSupport.ok} label="Microphone" detail={micSupport.ok ? 'Available' : (micSupport.secure ? 'Not supported by this browser' : 'Needs HTTPS or localhost')} warn />
            {a.engineUsed && <p className="text-[11px] text-[#8A96AB]">Last reply spoken with: {a.engineUsed === 'offline' ? 'offline voice' : a.engineUsed === 'browser' ? 'browser voice' : 'no voice (text only)'}</p>}
          </section>
        </div>
      </div>
    </div>
  );
};

const StatusRow = ({ ok, label, detail, warn, icon: Icon }) => {
  const Ico = Icon || (ok ? CheckCircle2 : AlertTriangle);
  const cls = ok ? 'text-[#137C77]' : warn ? 'text-amber-600' : 'text-rose-600';
  return (
    <div className="flex items-start gap-3">
      <Ico className={`w-4 h-4 mt-0.5 shrink-0 ${cls}`} />
      <div className="min-w-0">
        <div className="text-sm font-bold text-[#14213D]">{label}</div>
        <div className="text-xs text-[#52607A] break-words">{detail}</div>
      </div>
    </div>
  );
};

export default AetherVoicePanel;
