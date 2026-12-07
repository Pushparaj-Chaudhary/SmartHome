/**
 * Speech output (English only). Prefers the offline Piper voices served by the backend; falls back to the browser's own
 * voices when offline voices are not installed.
 */
import api from '../api';

// A tiny silent WAV used to "unlock" audio playback on phones inside a tap handler.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

let audioEl = null;
let beepCtx = null;
let currentStop = null;

export const unlockAudio = () => {
  try {
    if (!audioEl) audioEl = new Audio();
    audioEl.src = SILENT_WAV;
    audioEl.play().catch(() => {});
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx && !beepCtx) beepCtx = new Ctx();
    beepCtx?.resume();
  } catch { /* ignore */ }
};

/** Short "I'm listening" tone. */
export const chime = (volume = 1) => {
  try {
    if (!beepCtx) return;
    const osc = beepCtx.createOscillator();
    const gain = beepCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, beepCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.15 * volume + 0.0001, beepCtx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, beepCtx.currentTime + 0.18);
    osc.connect(gain); gain.connect(beepCtx.destination);
    osc.start(); osc.stop(beepCtx.currentTime + 0.2);
  } catch { /* ignore */ }
};

export const stopSpeaking = () => {
  if (currentStop) { currentStop(); currentStop = null; }
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  try { audioEl?.pause(); } catch { /* ignore */ }
};

const playOffline = async (text, { lang = 'en', gender, volume }) => {
  const res = await api.post('/voice/speak', { text, lang: 'en', gender }, { responseType: 'arraybuffer', timeout: 30000 });
  const blob = new Blob([res.data], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  if (!audioEl) audioEl = new Audio();
  audioEl.src = url;
  audioEl.volume = Math.min(1, Math.max(0, volume));
  return new Promise((resolve, reject) => {
    const done = () => { URL.revokeObjectURL(url); currentStop = null; resolve(); };
    currentStop = () => { try { audioEl.pause(); } catch { /* ignore */ } done(); };
    audioEl.onended = done;
    audioEl.onerror = () => { URL.revokeObjectURL(url); currentStop = null; reject(new Error('Audio playback failed')); };
    audioEl.play().catch((err) => { URL.revokeObjectURL(url); currentStop = null; reject(err); });
  });
};

const LANG_TAG = { en: 'en' };
const MALE_HINT = /male|david|mark|ravi|hemant|daniel|alex|james|guy|george|rishi|prabhat|madhur|ryan|fred/i;
const FEMALE_HINT = /female|zira|heera|kalpana|samantha|susan|hazel|karen|victoria|aria|jenny|swara|neerja|sapna|amy|google/i;

export const listBrowserVoices = () => {
  try { return window.speechSynthesis?.getVoices() || []; } catch { return []; }
};

export const pickBrowserVoice = (lang = 'en', gender) => {
  const voices = listBrowserVoices();
  const tag = LANG_TAG[lang] || 'en';
  const pool = voices.filter((v) => v.lang?.toLowerCase().startsWith(tag));
  if (!pool.length) return null;
  const wantMale = gender === 'male';
  const byGender = pool.filter((v) => (wantMale ? MALE_HINT.test(v.name) && !/female/i.test(v.name) : FEMALE_HINT.test(v.name) || !MALE_HINT.test(v.name)));
  return (byGender[0] || pool[0]);
};

const playBrowser = (text, { lang = 'en', gender, volume }) => new Promise((resolve, reject) => {
  if (!('speechSynthesis' in window)) return reject(new Error('This browser has no speech synthesis.'));
  const voice = pickBrowserVoice(lang, gender);
  if (!voice) return reject(new Error('No speech synthesis voice is installed on this device.'));
  const u = new SpeechSynthesisUtterance(text);
  if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US';
  u.volume = Math.min(1, Math.max(0, volume));
  u.onend = () => { currentStop = null; resolve(); };
  u.onerror = (e) => { currentStop = null; if (e.error === 'canceled' || e.error === 'interrupted') resolve(); else reject(new Error(e.error || 'Speech failed')); };
  currentStop = () => { window.speechSynthesis.cancel(); resolve(); };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
});

/**
 * Speaks text. Returns which engine was used: 'offline' | 'browser' | 'none'.
 * Never throws: a failed voice must not break the conversation (the text is still shown).
 */
export const speak = async (text, { lang = 'en', gender = 'female', volume = 1, muted = false, engine = 'offline', offlineReady = true } = {}) => {
  if (muted || !text) return { engine: 'none' };
  const opts = { lang: 'en', gender, volume };
  if (engine === 'offline' && offlineReady) {
    try { await playOffline(text, opts); return { engine: 'offline' }; } catch { /* fall back below */ }
  }
  try { await playBrowser(text, opts); return { engine: 'browser' }; } catch (err) { return { engine: 'none', error: err.message }; }
};
