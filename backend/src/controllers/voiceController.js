import { voiceService } from '../services/voice/voiceService.js';
import { getAsrStatus, transcribePcm16 } from '../services/voice/asrService.js';
import { getTtsStatus, synthesize } from '../services/voice/ttsService.js';
import { getEspPresence } from '../services/devicePresence.js';

const VALID_LANGS = ['en'];
const lang = () => 'en';

/** GET /api/voice/status: what is installed and ready (used by the dashboard panel). */
export const getVoiceStatus = (req, res) => {
  res.json({
    success: true,
    asr: getAsrStatus(),
    tts: getTtsStatus(),
    esp: getEspPresence(),
    wakePhrase: 'hey edith'
  });
};

/** POST /api/voice/transcribe  body: raw 16-bit mono 16 kHz PCM (application/octet-stream) */
export const transcribe = async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ success: false, code: 'bad_request', message: 'Send raw 16 kHz 16-bit mono PCM audio as application/octet-stream.' });
    }
    console.log(`[Voice] /transcribe received ${req.body.length} bytes PCM (${Math.round(req.body.length / 32000 * 1000)} ms)`);
    const result = await transcribePcm16(req.body, 'en');
    return res.json({ success: true, ...result });
  } catch (err) {
    if (err.code === 'asr_unavailable') return res.status(503).json({ success: false, code: err.code, message: err.message });
    if (err.code === 'audio_too_long') return res.status(413).json({ success: false, code: err.code, message: err.message });
    console.error('[Voice] transcription failed:', err.message);
    return res.status(500).json({ success: false, code: 'asr_failed', message: 'Speech recognition failed.' });
  }
};

/** POST /api/voice/command  { text, sessionId } */
export const command = async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 300) {
      return res.status(400).json({ success: false, code: 'bad_request', message: 'Send a "text" field of 1 to 300 characters.' });
    }
    const sessionId = String(req.body?.sessionId || 'default').slice(0, 64);
    const result = await voiceService.handleCommand({
      userId: req.user?.id,
      userRole: req.user?.role,
      sessionId,
      text,
      lang: 'en'
    });
    return res.json(result);
  } catch (err) {
    console.error('[Voice] command failed:', err.message);
    return res.status(500).json({ success: false, code: 'command_failed', message: 'The voice command could not be processed.' });
  }
};

/** POST /api/voice/speak  { text, gender, speed } -> audio/wav */
export const speak = async (req, res) => {
  try {
    const { text, gender, speed } = req.body || {};
    if (typeof text !== 'string' || !text.trim() || text.length > 300) {
      return res.status(400).json({ success: false, code: 'bad_request', message: 'Send a "text" field of 1 to 300 characters.' });
    }
    const { wav, voiceId } = await synthesize({ text, lang: 'en', gender, speed });
    res.set({ 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'X-Voice-Id': voiceId });
    return res.send(wav);
  } catch (err) {
    if (err.code === 'tts_unavailable') return res.status(503).json({ success: false, code: err.code, message: err.message });
    if (err.code === 'bad_request') return res.status(400).json({ success: false, code: err.code, message: err.message });
    console.error('[Voice] speech synthesis failed:', err.message);
    return res.status(500).json({ success: false, code: 'tts_failed', message: 'Speech output failed.' });
  }
};
