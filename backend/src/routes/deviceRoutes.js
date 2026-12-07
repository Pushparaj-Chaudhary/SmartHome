import express from 'express';
import {
  getDevices,
  registerDevice,
  getDeviceStatus
} from '../controllers/deviceController.js';
import { requireAuth, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth);

router.get('/', getDevices);
router.post('/', requireAdmin, registerDevice);
router.get('/:id/status', getDeviceStatus);

export default router;
