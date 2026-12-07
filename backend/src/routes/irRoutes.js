import express from 'express';
import {
  startLearning,
  getCommandsByAppliance,
  saveCommand,
  updateCommand,
  deleteCommand,
  sendCommand
} from '../controllers/irController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth);

router.post('/:applianceId/learn', startLearning);
router.get('/:applianceId/commands', getCommandsByAppliance);
router.post('/:applianceId/commands', saveCommand);
router.put('/commands/:commandId', updateCommand);
router.delete('/commands/:commandId', deleteCommand);
router.post('/commands/:commandId/send', sendCommand);

export default router;
