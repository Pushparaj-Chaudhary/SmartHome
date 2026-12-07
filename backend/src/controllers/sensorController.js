import { SensorRepo, ApplianceRepo } from '../models/repo.js';
import { getLatestClimate } from '../services/telemetryCache.js';
import { getEnergyMetrics } from '../services/energyService.js';
import { isValidId } from '../utils/validation.js';

const isDev = () => process.env.NODE_ENV !== 'production';

export const getRoomClimate = (req, res) => {
  const climate = getLatestClimate({ maxAgeMs: 120000 });
  return res.json({ success: true, data: climate });
};

export const getSensorHistory = async (req, res) => {
  try {
    const { applianceId } = req.params;
    if (!isValidId(applianceId)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    if (req.user && req.user.role !== 'admin') {
      const appliance = await ApplianceRepo.findById(applianceId);
      if (appliance && appliance.userId && appliance.userId !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
      }
    }

    let parsedLimit = parseInt(req.query.limit, 10);
    if (Number.isNaN(parsedLimit)) {
      parsedLimit = 50;
    } else {
      parsedLimit = Math.max(1, Math.min(500, parsedLimit));
    }

    const history = await SensorRepo.getHistory(applianceId, parsedLimit);
    return res.json({ success: true, count: history.length, data: history });
  } catch (err) {
    console.error('[Sensor] getSensorHistory error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve sensor history', ...(isDev() && { error: err.message }) });
  }
};

export const getEnergyOverview = async (req, res) => {
  try {
    const filter = {};
    if (req.user && req.user.role !== 'admin') {
      filter.userId = req.user.id;
    }
    const appliances = await ApplianceRepo.find(filter);
    const metrics = getEnergyMetrics(appliances);
    return res.json({
      success: true,
      data: metrics
    });
  } catch (err) {
    console.error('[Sensor] getEnergyOverview error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve energy overview', ...(isDev() && { error: err.message }) });
  }
};
