/**
 * Offline speech recognition (Whisper through sherpa-onnx). Audio never leaves the laptop.
 * English-only speech recognition pipeline.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { ASR_MODELS, asrModelDir, voiceOptions } from './voiceConfig.js';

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

const LANGS = { en: 'en' };
const SAMPLE_RATE = 16000;
const MIN_SAMPLES = Math.round(SAMPLE_RATE * 0.20);
const MAX_SAMPLES = SAMPLE_RATE * 15;
const MAX_RECOGNIZERS = 3;

const findFile = (dir, regex) => {
  try {
    const f = fs.readdirSync(dir).find((name) => regex.test(name));
    return f ? path.join(dir, f) : null;
  } catch {
    return null;
  }
};

const modelFiles = (modelId) => {
  const dir = asrModelDir(modelId);
  return {
    dir,
    encoder: findFile(dir, /encoder.*int8\.onnx$/) || findFile(dir, /encoder.*\.onnx$/),
    decoder: findFile(dir, /decoder.*int8\.onnx$/) || findFile(dir, /decoder.*\.onnx$/),
    tokens: findFile(dir, /tokens\.txt$/)
  };
};

const recognizers = new Map();
let queue = Promise.resolve();

export const getAsrStatus = () => {
  const modelId = voiceOptions.asrModel();
  const files = modelFiles(modelId);
  const modelPresent = Boolean(files.encoder && files.decoder && files.tokens);
  const engine = loadSherpa();
  let reason = null;
  if (!engine) reason = `sherpa-onnx-node is not installed (${sherpaError?.message || 'unknown error'}). Run: npm install`;
  else if (!modelPresent) reason = `Speech model "${modelId}" not found in ${files.dir}. Run: npm run voice:models`;
  return {
    engine: 'sherpa-onnx (Whisper)',
    modelId,
    installed: Boolean(engine),
    modelPresent,
    available: Boolean(engine && modelPresent),
    reason,
    languages: ['en'],
    loaded: [...recognizers.keys()]
  };
};

const getRecognizer = async () => {
  const key = 'en_transcribe';
  if (recognizers.has(key)) return recognizers.get(key);
  const status = getAsrStatus();
  if (!status.available) {
    const err = new Error(status.reason);
    err.code = 'asr_unavailable';
    throw err;
  }
  const files = modelFiles(status.modelId);
  const threads = voiceOptions.asrThreads();
  console.log(`[ASR] Loading Whisper ${status.modelId} (${threads} threads)`);
  const promise = loadSherpa().OfflineRecognizer.createAsync({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      whisper: { encoder: files.encoder, decoder: files.decoder, language: 'en', task: 'transcribe', tailPaddings: -1 },
      tokens: files.tokens,
      numThreads: threads,
      provider: 'cpu',
      debug: 0
    }
  }).then((rec) => {
    rec._modelId = status.modelId;
    return rec;
  });
  recognizers.set(key, promise);
  if (recognizers.size > MAX_RECOGNIZERS) recognizers.delete(recognizers.keys().next().value);
  promise.catch(() => recognizers.delete(key));
  return promise;
};

/** Whisper sometimes "hears" text in silence. These are not real commands. */
const NOISE_TEXT = new Set(['you', 'thank you', 'thanks', 'thanks for watching', 'thank you for watching', 'bye', 'okay', 'uh', 'um', 'hmm']);
const cleanText = (raw) => {
  let t = String(raw || '').replace(/\[[^\]]*\]|\([^)]*\)|[♪♫]+/g, ' ').replace(/\s+/g, ' ').trim();
  const bare = t.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  if (bare.length < 2 || NOISE_TEXT.has(bare)) return '';
  return t;
};

/** @param {Buffer} pcm 16-bit little-endian mono PCM at 16 kHz */
export const transcribePcm16 = (pcm, _lang = 'en') => {
  const run = async () => {
    const samplesCount = Math.floor(pcm.length / 2);
    const durationMs = Math.round((samplesCount / SAMPLE_RATE) * 1000);
    if (samplesCount < MIN_SAMPLES) {
      console.log(`[ASR] Utterance too short: ${durationMs} ms (${samplesCount} samples)`);
      return { text: '', reason: 'too_short', durationMs };
    }
    if (samplesCount > MAX_SAMPLES) {
      const err = new Error('Audio is longer than 15 seconds.');
      err.code = 'audio_too_long';
      throw err;
    }
    const samples = new Float32Array(samplesCount);
    let energy = 0;
    for (let i = 0; i < samplesCount; i++) {
      const v = pcm.readInt16LE(i * 2) / 32768;
      samples[i] = v;
      energy += v * v;
    }
    const rms = Math.sqrt(energy / samplesCount);
    if (rms < 0.002) {
      console.log(`[ASR] Silence detected (RMS: ${rms.toFixed(5)} < 0.002, duration: ${durationMs} ms)`);
      return { text: '', reason: 'silence', durationMs };
    }

    const recognizer = await getRecognizer();
    const modelId = recognizer?._modelId || voiceOptions.asrModel();
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples });
    const started = Date.now();
    await recognizer.decodeAsync(stream);
    const result = recognizer.getResult(stream);
    const text = cleanText(result.text);
    const decodeMs = Date.now() - started;
    console.log(`[ASR] Decoded ${durationMs} ms audio in ${decodeMs} ms (model: ${modelId}, lang: en, rms: ${rms.toFixed(4)}): "${result.text}" => "${text}"`);
    return { text, language: 'en', durationMs, decodeMs };
  };
  // One decode at a time keeps the laptop responsive.
  const job = queue.then(run, run);
  queue = job.catch(() => {});
  return job;
};
