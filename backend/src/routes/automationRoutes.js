import express from 'express';
import {
  getAutomations,
  createAutomation,
  updateAutomation,
  deleteAutomation,
  runAutomationManual,
  getClimateGuard,
  updateClimateGuard
} from '../controllers/automationController.js';
import { requireAuth, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth);

// Climate Guard endpoints (must be declared before /:id)
router.get('/climate-guard', getClimateGuard);
router.put('/climate-guard', requireAdmin, updateClimateGuard);

router.get('/', getAutomations);
router.post('/', createAutomation);
router.put('/:id', updateAutomation);
router.delete('/:id', deleteAutomation);
router.post('/:id/run', runAutomationManual);

export default router;
