import express from 'express';
import { getSensorHistory, getEnergyOverview, getRoomClimate } from '../controllers/sensorController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth);

router.get('/climate/latest', getRoomClimate);
router.get('/energy/overview', getEnergyOverview);
router.get('/:applianceId/history', getSensorHistory);

export default router;
