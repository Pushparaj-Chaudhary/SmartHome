import express from 'express';
import { getVoiceStatus, transcribe, command, speak } from '../controllers/voiceController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = express.Router();

// Every voice endpoint needs a logged-in user, like the rest of the API.
router.use(requireAuth);

router.get('/status', getVoiceStatus);
router.post('/command', command);
router.post('/speak', speak);
// Raw audio (about 32 KB per second of speech). 15 seconds max.
router.post('/transcribe', express.raw({ type: 'application/octet-stream', limit: '1mb' }), transcribe);

export default router;
