import express from 'express';
import {
  getAllAppliances,
  getApplianceById,
  createAppliance,
  updateAppliance,
  deleteAppliance,
  controlAppliance,
  getApplianceStatus
} from '../controllers/applianceController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth);

router.get('/', getAllAppliances);
router.post('/', createAppliance);
router.get('/:id', getApplianceById);
router.put('/:id', updateAppliance);
router.delete('/:id', deleteAppliance);

router.post('/:id/control', controlAppliance);
router.get('/:id/status', getApplianceStatus);

export default router;
