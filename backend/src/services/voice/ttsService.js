/**
 * Offline speech output (English Piper voices through sherpa-onnx). Returns WAV audio the browser can play.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { TTS_VOICES, ttsVoiceDir, voiceOptions } from './voiceConfig.js';

const require = createRequire(import.meta.url);

let sherpa = null;
let sherpaError = null;
const loadSherpa = () => {
  if (sherpa || sherpaError) return sherpa;
  try {
    sherpa = require('sherpa-onnx-node');
  } catch (err) {
    sherpaError = err;
  }
  return sherpa;
};

const findFile = (dir, regex) => {
  try {
    const f = fs.readdirSync(dir).find((name) => regex.test(name));
    return f ? path.join(dir, f) : null;
  } catch {
    return null;
  }
};

const voiceFiles = (voiceId) => {
  const dir = ttsVoiceDir(voiceId);
  return {
    dir,
    model: findFile(dir, /\.onnx$/),
    tokens: findFile(dir, /^tokens\.txt$/),
    dataDir: fs.existsSync(path.join(dir, 'espeak-ng-data')) ? path.join(dir, 'espeak-ng-data') : null
  };
};

const voiceInstalled = (voiceId) => {
  const f = voiceFiles(voiceId);
  return Boolean(f.model && f.tokens && f.dataDir);
};

const engines = new Map();
const cache = new Map();
const CACHE_MAX = 40;
let queue = Promise.resolve();

export const getTtsStatus = () => {
  const engine = loadSherpa();
  const voices = {};
  Object.entries(TTS_VOICES).forEach(([id, v]) => {
    voices[id] = { lang: v.lang, gender: v.gender, installed: voiceInstalled(id) };
  });
  const any = Object.values(voices).some((v) => v.installed);
  return {
    engine: 'sherpa-onnx (Piper)',
    enabled: voiceOptions.ttsEnabled(),
    installed: Boolean(engine),
    available: Boolean(engine && any && voiceOptions.ttsEnabled()),
    reason: !engine ? `sherpa-onnx-node is not installed (${sherpaError?.message || 'unknown error'})`
      : !any ? 'No voice models found. Run: npm run voice:models' : null,
    voices
  };
};

const pickVoice = (_lang, gender) => {
  const want = `en-${gender === 'male' ? 'male' : 'female'}`;
  if (TTS_VOICES[want] && voiceInstalled(want)) return want;
  const other = `en-${gender === 'male' ? 'female' : 'male'}`;
  if (TTS_VOICES[other] && voiceInstalled(other)) return other;
  return null;
};

const prepareText = (text) => {
  let t = String(text || '').replace(/[*_`#~|<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  t = t.replace(/ESP32/g, 'E S P 32');
  return t;
};

const toWav = (samples, sampleRate) => {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return buf;
};

const getEngine = (voiceId) => {
  if (engines.has(voiceId)) return engines.get(voiceId);
  const f = voiceFiles(voiceId);
  const engine = new (loadSherpa().OfflineTts)({
    model: { vits: { model: f.model, tokens: f.tokens, dataDir: f.dataDir }, numThreads: 2, provider: 'cpu', debug: false },
    maxNumSentences: 1
  });
  engines.set(voiceId, engine);
  return engine;
};

export const synthesize = ({ text, lang = 'en', gender = 'female', speed = 1 }) => {
  const run = async () => {
    if (!voiceOptions.ttsEnabled()) { const e = new Error('Offline voice output is disabled.'); e.code = 'tts_unavailable'; throw e; }
    if (!loadSherpa()) { const e = new Error('sherpa-onnx-node is not installed.'); e.code = 'tts_unavailable'; throw e; }
    const voiceId = pickVoice(lang, gender);
    if (!voiceId) { const e = new Error('No offline English voice is installed.'); e.code = 'tts_unavailable'; throw e; }
    const clean = prepareText(text);
    if (!clean) { const e = new Error('Nothing to say.'); e.code = 'bad_request'; throw e; }
    const rate = Math.min(1.4, Math.max(0.7, Number(speed) || 1));
    const key = `${voiceId}|${rate}|${clean}`;
    if (cache.has(key)) {
      const hit = cache.get(key);
      cache.delete(key); cache.set(key, hit);
      return { ...hit, cached: true };
    }
    const audio = await getEngine(voiceId).generateAsync({ text: clean, sid: 0, speed: rate });
    if (!audio?.samples?.length) { const e = new Error('Voice produced no audio.'); e.code = 'tts_failed'; throw e; }
    const result = { wav: toWav(audio.samples, audio.sampleRate), voiceId, sampleRate: audio.sampleRate };
    cache.set(key, result);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    return result;
  };
  const job = queue.then(run, run);
  queue = job.catch(() => {});
  return job;
};
