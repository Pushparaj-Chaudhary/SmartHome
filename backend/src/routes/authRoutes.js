import express from 'express';
import { register, login, me } from '../controllers/authController.js';
import { requireAuth, optionalAuth } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/register', optionalAuth, register);
router.post('/login', login);
router.get('/me', requireAuth, me);

export default router;
