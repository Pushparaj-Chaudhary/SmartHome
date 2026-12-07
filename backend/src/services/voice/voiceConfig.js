/**
 * Where the offline voice models live and which ones EDITH uses.
 *
 * IMPORTANT: keep `sherpa-onnx-node` pinned to 1.13.8. Version 2.x removed the built-in
 * phonemizer that Piper voices need, so offline speech output stops working.
 */
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const MODELS_DIR = process.env.VOICE_MODELS_DIR
  ? path.resolve(process.env.VOICE_MODELS_DIR)
  : path.resolve(__dirname, '../../../models');

const REL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download';

// Speech recognition: Whisper models (English).
// tiny / tiny.en = fastest, base / base.en = good default, small / small.en = most accurate.
export const ASR_MODELS = {
  tiny: { id: 'tiny', release: 'sherpa-onnx-whisper-tiny', approxMb: 116, url: `${REL}/asr-models/sherpa-onnx-whisper-tiny.tar.bz2` },
  base: { id: 'base', release: 'sherpa-onnx-whisper-base', approxMb: 207, url: `${REL}/asr-models/sherpa-onnx-whisper-base.tar.bz2` },
  small: { id: 'small', release: 'sherpa-onnx-whisper-small', approxMb: 639, url: `${REL}/asr-models/sherpa-onnx-whisper-small.tar.bz2` },
  'tiny.en': { id: 'tiny.en', release: 'sherpa-onnx-whisper-tiny.en', approxMb: 116, url: `${REL}/asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2` },
  'base.en': { id: 'base.en', release: 'sherpa-onnx-whisper-base.en', approxMb: 207, url: `${REL}/asr-models/sherpa-onnx-whisper-base.en.tar.bz2` },
  'small.en': { id: 'small.en', release: 'sherpa-onnx-whisper-small.en', approxMb: 639, url: `${REL}/asr-models/sherpa-onnx-whisper-small.en.tar.bz2` }
};
export const DEFAULT_ASR_MODEL = 'base';

// Speech output: English Piper voices. The .onnx file inside each folder is found automatically.
const tts = (release) => ({ release, url: `${REL}/tts-models/${release}.tar.bz2`, approxMb: 67 });
export const TTS_VOICES = {
  'en-female': { lang: 'en', gender: 'female', ...tts('vits-piper-en_US-amy-low') },
  'en-male': { lang: 'en', gender: 'male', ...tts('vits-piper-en_US-ryan-low') }
};

export const asrModelDir = (id) => path.join(MODELS_DIR, 'asr', id);
export const ttsVoiceDir = (voiceId) => path.join(MODELS_DIR, 'tts', TTS_VOICES[voiceId].release);

export const voiceOptions = {
  asrModel: () => (ASR_MODELS[process.env.VOICE_ASR_MODEL] ? process.env.VOICE_ASR_MODEL : DEFAULT_ASR_MODEL),
  asrThreads: () => Math.max(1, Number(process.env.VOICE_ASR_THREADS) || 2),
  ttsEnabled: () => String(process.env.VOICE_TTS_ENABLED ?? 'true') !== 'false'
};
