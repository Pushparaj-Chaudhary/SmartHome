import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { AudioCapture, getMicSupport } from '../services/voice/audioCapture';
import { matchWake, stripWake } from '../services/voice/wakeWord';
import { speak, stopSpeaking, unlockAudio, chime } from '../services/voice/speech';
import { getVoiceStatus, sendVoiceCommand, transcribeAudio } from '../services/api';

/**
 * Edith voice assistant controller (English only).
 *
 * Flow for every phrase:  microphone -> (silence detection) -> offline speech recognition on the laptop
 *                         -> command (backend checks the ESP32 and waits for confirmation) -> spoken reply.
 * The microphone is paused while Edith is thinking or speaking so it never hears itself.
 */

const SETTINGS_KEY = 'edith_voice_settings';
const DEFAULT_SETTINGS = { lang: 'en', gender: 'female', volume: 1, muted: false, wake: false, engine: 'offline' };
const FOLLOW_UP_MS = 15000;
const WAKE_FOLLOW_UP_MS = 10000;
const MANUAL_IDLE_MS = 15000;

const loadSettings = () => {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'), lang: 'en' };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

const newId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${(performance.now() * 1000).toString(16)}`);

const getSessionId = () => {
  try {
    let id = sessionStorage.getItem('edith_session');
    if (!id) { id = newId(); sessionStorage.setItem('edith_session', id); }
    return id;
  } catch {
    return 'default';
  }
};

const micErrorMessage = (err) => {
  switch (err.code) {
    case 'denied': return { title: 'Microphone blocked', message: 'Allow the microphone for this page (lock icon in the address bar), then tap the microphone again.' };
    case 'no_device': return { title: 'No microphone found', message: 'Connect or enable a microphone and try again.' };
    case 'insecure': return { title: 'Secure page needed', message: 'Browsers only allow the microphone on HTTPS or on localhost. Open the dashboard through HTTPS (see docs/VOICE_ASSISTANT.md), or type your command below.' };
    case 'no_api': return { title: 'Microphone not supported', message: 'This browser cannot access the microphone. Try a current version of Chrome, Edge, Firefox or Safari.' };
    default: return { title: 'Microphone problem', message: err.message || 'Could not start the microphone.' };
  }
};

const apiErrorMessage = (err) => {
  const data = err.response?.data;
  if (err.response?.status === 503 && data?.code === 'asr_unavailable') return { title: 'Offline speech recognition is not ready', message: data.message };
  if (err.response?.status === 401) return { title: 'Please sign in again', message: 'Your session has expired.' };
  if (err.response?.status === 413) return { title: 'That was too long', message: 'Please keep each command under 15 seconds.' };
  if (!err.response) return { title: 'Cannot reach the server', message: 'Check that the EDITH Home backend is running and you are on the same network.' };
  return { title: 'Voice request failed', message: data?.message || err.message };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const AetherVoiceContext = createContext(null);
export const useAether = () => useContext(AetherVoiceContext);

export const AetherVoiceProvider = ({ children }) => {
  const { user } = useAuth();
  const [settings, setSettings] = useState(loadSettings);
  const [status, setStatus] = useState('idle'); // idle | listening | processing | speaking
  const [armed, setArmed] = useState(false);
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [heard, setHeard] = useState('');
  const [response, setResponse] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);
  const [caps, setCaps] = useState(null);
  const [engineUsed, setEngineUsed] = useState(null);
  const [awaitingWake, setAwaitingWake] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const capsRef = useRef(null);
  capsRef.current = caps;
  const captureRef = useRef(null);
  const busyRef = useRef(false);
  const armedRef = useRef(false);
  const followUpUntil = useRef(0);
  const idleTimer = useRef(null);
  const statusRef = useRef('idle');
  const sessionId = useRef(getSessionId());
  const handlerRef = useRef(null);

  const setStatusBoth = (s) => { statusRef.current = s; setStatus(s); };
  const micSupport = getMicSupport();

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch, lang: 'en' };
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await getVoiceStatus();
      setCaps(res.data);
      return res.data;
    } catch {
      setCaps(null);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!user) { setCaps(null); return undefined; }
    refreshStatus();
    const t = setInterval(refreshStatus, 20000);
    return () => clearInterval(t);
  }, [user, refreshStatus]);

  const clearIdleTimer = () => { clearTimeout(idleTimer.current); idleTimer.current = null; };

  const releaseMic = useCallback(async () => {
    clearIdleTimer();
    const cap = captureRef.current;
    captureRef.current = null;
    if (cap) await cap.stop();
    setLevel(0);
  }, []);

  const goIdle = useCallback(async () => {
    await releaseMic();
    setStatusBoth('idle');
  }, [releaseMic]);

  const resumeListening = useCallback(() => {
    const cap = captureRef.current;
    if (!cap) { setStatusBoth('idle'); return; }
    clearIdleTimer();
    cap.resume();
    setStatusBoth('listening');
    setAwaitingWake(armedRef.current && Date.now() >= followUpUntil.current);
    if (!armedRef.current) {
      idleTimer.current = setTimeout(() => {
        if (statusRef.current === 'listening' && !busyRef.current) goIdle();
      }, MANUAL_IDLE_MS);
    }
  }, [goIdle]);

  const ensureCapture = useCallback(async () => {
    if (captureRef.current) return captureRef.current;
    const cap = new AudioCapture({
      onLevel: (l) => setLevel(l),
      onSpeechStart: () => clearIdleTimer(),
      onUtterance: (pcm) => handlerRef.current?.onUtterance(pcm)
    });
    await cap.start();
    captureRef.current = cap;
    return cap;
  }, []);

  const addHistory = (entry) => setHistory((h) => [...h.slice(-59), { id: newId(), at: Date.now(), ...entry }]);

  /** Sends a sentence to the backend and speaks the answer. Returns what to do next. */
  const processText = useCallback(async (rawText, { fromVoice }) => {
    const s = settingsRef.current;
    let commandText = rawText;
    let weak = false;
    const inFollowUp = Date.now() < followUpUntil.current;

    if (fromVoice && armedRef.current && !inFollowUp) {
      const m = matchWake(rawText);
      if (!m.matched) {
        console.log(`[Edith] Wake word active: heard "${rawText}" without "Hey Edith"`);
        setHeard(`"${rawText}" (say "Hey Edith" first)`);
        return;
      }
      if (!m.command) {
        if (m.strong) { chime(s.muted ? 0 : s.volume); followUpUntil.current = Date.now() + WAKE_FOLLOW_UP_MS; setTranscript(rawText); setHeard(''); }
        return;
      }
      commandText = m.command;
      weak = !m.strong;
    } else if (fromVoice) {
      commandText = stripWake(rawText) || rawText;
    }

    setTranscript(rawText);
    setHeard('');
    const res = await sendVoiceCommand({ text: commandText, lang: 'en', sessionId: sessionId.current });
    const data = res.data;
    if (weak && data.status === 'unknown') return; // ordinary conversation, not for Edith

    addHistory({ role: 'user', text: rawText, via: fromVoice ? 'voice' : 'typed' });
    addHistory({ role: 'edith', text: data.reply, status: data.status, results: data.results, assumed: data.assumed });
    setResponse({ text: data.reply, status: data.status, expectsReply: data.expectsReply, results: data.results });

    if (data.reply) {
      setStatusBoth('speaking');
      const out = await speak(data.reply, {
        lang: 'en', gender: s.gender, volume: s.volume, muted: s.muted, engine: s.engine,
        offlineReady: Boolean(capsRef.current?.tts?.available)
      });
      setEngineUsed(out.engine);
      if (fromVoice) await sleep(350); // let the room echo fade before listening again
    }
    if (data.expectsReply) followUpUntil.current = Date.now() + FOLLOW_UP_MS;
    else followUpUntil.current = 0;
  }, []);

  const afterTurn = useCallback(async () => {
    if (armedRef.current) { resumeListening(); return; }
    if (captureRef.current && Date.now() < followUpUntil.current) { resumeListening(); return; }
    await goIdle();
  }, [goIdle, resumeListening]);

  handlerRef.current = {
    onUtterance: async (pcm) => {
      if (busyRef.current) return;
      busyRef.current = true;
      clearIdleTimer();
      captureRef.current?.pause();
      setStatusBoth('processing');
      setLevel(0);
      try {
        console.log(`[Edith] Sending ${pcm.length} audio samples (${(pcm.length / 16000).toFixed(2)}s) to /voice/transcribe (lang: en)...`);
        const tr = await transcribeAudio(pcm, 'en');
        const text = (tr.data?.text || '').trim();
        console.log('[Edith] Server transcription result:', tr.data);
        if (text) {
          await processText(text, { fromVoice: true });
        } else {
          console.warn('[Edith] Speech captured, but no words were recognized (silence, quiet voice, or noise)');
          setHeard('(could not recognize words - speak louder or closer to mic)');
        }
      } catch (err) {
        console.error('[Edith] Transcribe failed:', err);
        setError(apiErrorMessage(err));
      } finally {
        busyRef.current = false;
      }
      await afterTurn();
    }
  };

  /** Microphone button. */
  const toggleListening = useCallback(async () => {
    setError(null);
    const st = statusRef.current;
    if (st === 'processing') return;
    if (st === 'speaking') { stopSpeaking(); return; }
    if (st === 'listening') {
      if (armedRef.current && Date.now() < followUpUntil.current) { followUpUntil.current = 0; resumeListening(); return; }
      if (armedRef.current) { followUpUntil.current = Date.now() + FOLLOW_UP_MS; chime(settingsRef.current.volume); resumeListening(); return; }
      await goIdle();
      return;
    }
    unlockAudio();
    try {
      await ensureCapture();
    } catch (err) {
      setError(micErrorMessage(err));
      return;
    }
    if (settingsRef.current.wake) { armedRef.current = true; setArmed(true); }
    followUpUntil.current = Date.now() + FOLLOW_UP_MS; // pressing the button counts as saying "Hey Edith"
    chime(settingsRef.current.volume);
    resumeListening();
  }, [ensureCapture, goIdle, resumeListening]);

  const setWake = useCallback(async (enabled) => {
    setError(null);
    updateSettings({ wake: enabled });
    if (enabled) {
      unlockAudio();
      try {
        await ensureCapture();
        armedRef.current = true;
        setArmed(true);
        followUpUntil.current = 0;
        if (!busyRef.current && statusRef.current !== 'speaking') resumeListening();
      } catch (err) {
        setError(micErrorMessage(err));
        updateSettings({ wake: false });
      }
    } else {
      armedRef.current = false;
      setArmed(false);
      setAwaitingWake(false);
      if (!busyRef.current && statusRef.current !== 'speaking') await goIdle();
    }
  }, [ensureCapture, goIdle, resumeListening, updateSettings]);

  /** Typed commands (also used by the Yes/No buttons and quick chips). */
  const sendText = useCallback(async (text) => {
    const clean = String(text || '').trim();
    if (!clean || busyRef.current) return;
    setError(null);
    unlockAudio();
    busyRef.current = true;
    captureRef.current?.pause();
    setStatusBoth('processing');
    try {
      await processText(clean, { fromVoice: false });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      busyRef.current = false;
    }
    await afterTurn();
  }, [afterTurn, processText]);

  const testVoice = useCallback(async () => {
    unlockAudio();
    const s = settingsRef.current;
    const sample = 'Hi! I am Edith. This is how I sound.';
    setStatusBoth('speaking');
    const out = await speak(sample, { lang: 'en', gender: s.gender, volume: s.volume, muted: false, engine: s.engine, offlineReady: Boolean(capsRef.current?.tts?.available) });
    setEngineUsed(out.engine);
    if (out.engine === 'none') setError({ title: 'No voice available', message: out.error || 'No offline or browser voice could be used for English.' });
    if (armedRef.current) resumeListening(); else setStatusBoth('idle');
  }, [resumeListening]);

  const clearHistory = useCallback(() => { setHistory([]); setResponse(null); setTranscript(''); setHeard(''); }, []);
  const dismissError = useCallback(() => setError(null), []);

  // Stop everything on sign-out or when the app closes
  useEffect(() => {
    if (user) return undefined;
    stopSpeaking();
    armedRef.current = false;
    setArmed(false);
    goIdle();
    return undefined;
  }, [user, goIdle]);

  useEffect(() => () => { stopSpeaking(); captureRef.current?.stop(); clearTimeout(idleTimer.current); }, []);

  const value = {
    settings, updateSettings, status, armed, awaitingWake, level, transcript, heard, response, history, error, caps, engineUsed, micSupport,
    toggleListening, setWake, sendText, testVoice, clearHistory, dismissError, refreshStatus
  };
  return <AetherVoiceContext.Provider value={value}>{children}</AetherVoiceContext.Provider>;
};
