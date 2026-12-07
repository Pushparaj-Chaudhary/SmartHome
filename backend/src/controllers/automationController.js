import { AutomationRepo, ApplianceRepo } from '../models/repo.js';
import { controlAppliance } from './applianceController.js';
import { broadcastNotification } from '../sockets/socketHandler.js';
import { sendAndConfirm } from '../services/controlConfirmation.js';
import { isValidId } from '../utils/validation.js';

const isDev = () => process.env.NODE_ENV !== 'production';

export const getAutomations = async (req, res) => {
  try {
    const filter = {};
    if (req.user && req.user.role !== 'admin') {
      filter.userId = req.user.id;
    }
    const rules = await AutomationRepo.find(filter);
    return res.json({ success: true, count: rules.length, data: rules });
  } catch (err) {
    console.error('[Automation] getAutomations error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve automation rules', ...(isDev() && { error: err.message }) });
  }
};

const VALID_TRIGGER_TYPES = ['time', 'sensor', 'appliance_state'];

const validateAutomationFields = (body, { isCreate = false } = {}) => {
  const { name, description, triggerType, triggerConfig, actions, isEnabled } = body || {};
  const updates = {};

  if (isCreate || name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) {
      return { error: 'Invalid name: must be a non-empty string' };
    }
    updates.name = name.trim();
  }
  if (description !== undefined) {
    if (typeof description !== 'string') {
      return { error: 'Invalid description: must be a string' };
    }
    updates.description = description;
  } else if (isCreate) {
    updates.description = '';
  }
  if (isCreate || triggerType !== undefined) {
    if (typeof triggerType !== 'string' || !VALID_TRIGGER_TYPES.includes(triggerType)) {
      return { error: 'Invalid triggerType: must be time, sensor, or appliance_state' };
    }
    updates.triggerType = triggerType;
  }
  if (triggerConfig !== undefined) {
    if (typeof triggerConfig !== 'object' || triggerConfig === null || Array.isArray(triggerConfig)) {
      return { error: 'Invalid triggerConfig: must be an object' };
    }
    updates.triggerConfig = triggerConfig;
  } else if (isCreate) {
    updates.triggerConfig = {};
  }
  if (isCreate || actions !== undefined) {
    if (
      !Array.isArray(actions) ||
      actions.length === 0 ||
      !actions.every((a) => typeof a === 'object' && a !== null && isValidId(a.applianceId))
    ) {
      return { error: 'Invalid actions: must be a non-empty array of objects with valid applianceId' };
    }
    updates.actions = actions;
  }
  if (isEnabled !== undefined) {
    if (typeof isEnabled !== 'boolean') {
      return { error: 'Invalid isEnabled: must be a boolean' };
    }
    updates.isEnabled = isEnabled;
  } else if (isCreate) {
    updates.isEnabled = true;
  }

  return { updates };
};

export const createAutomation = async (req, res) => {
  try {
    const { updates, error } = validateAutomationFields(req.body, { isCreate: true });
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const newRule = {
      id: `auto-${Date.now().toString(36)}`,
      userId: req.user ? req.user.id : 'user-001',
      ...updates,
      lastTriggered: null
    };

    const saved = await AutomationRepo.create(newRule);
    return res.status(201).json({ success: true, message: 'Automation rule created', data: saved });
  } catch (err) {
    console.error('[Automation] createAutomation error:', err);
    return res.status(500).json({ success: false, message: 'Failed to create automation rule', ...(isDev() && { error: err.message }) });
  }
};

export const updateAutomation = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid automation ID format.' });
    }

    const existing = await AutomationRepo.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Rule not found' });
    }

    if (req.user && req.user.role !== 'admin' && existing.userId && existing.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not own this automation rule' });
    }

    const { updates, error } = validateAutomationFields(req.body, { isCreate: false });
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const updated = await AutomationRepo.update(id, updates);
    return res.json({ success: true, message: 'Automation rule updated', data: updated });
  } catch (err) {
    console.error('[Automation] updateAutomation error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update automation rule', ...(isDev() && { error: err.message }) });
  }
};

export const deleteAutomation = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid automation ID format.' });
    }

    const existing = await AutomationRepo.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Rule not found' });
    }

    if (req.user && req.user.role !== 'admin' && existing.userId && existing.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not own this automation rule' });
    }

    const result = await AutomationRepo.delete(id);
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: 'Rule not found' });
    }
    return res.json({ success: true, message: 'Automation deleted' });
  } catch (err) {
    console.error('[Automation] deleteAutomation error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete automation rule', ...(isDev() && { error: err.message }) });
  }
};

export const runAutomationManual = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid automation ID format.' });
    }

    const rule = await AutomationRepo.findById(id);
    if (!rule) {
      return res.status(404).json({ success: false, message: 'Rule not found' });
    }

    if (req.user && req.user.role !== 'admin' && rule.userId && rule.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not own this automation rule' });
    }

    const results = [];
    let allConfirmed = true;

    // Execute actions in sequence
    for (const act of (rule.actions || [])) {
      const appliance = await ApplianceRepo.findById(act.applianceId);
      if (!appliance) {
        results.push({
          applianceId: act.applianceId,
          confirmed: false,
          reason: 'not_found',
          via: 'none'
        });
        allConfirmed = false;
        continue;
      }

      if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
        results.push({
          applianceId: act.applianceId,
          confirmed: false,
          reason: 'forbidden',
          via: 'none'
        });
        allConfirmed = false;
        continue;
      }

      // Update desiredState as they are
      await ApplianceRepo.update(act.applianceId, {
        desiredState: { ...appliance.desiredState, ...act.payload }
      });

      // Route through sendAndConfirm (updates reportedState ONLY on matching device report)
      const confirmResult = await sendAndConfirm(act.applianceId, act.payload, { timeoutMs: 4000 });

      results.push({
        applianceId: act.applianceId,
        confirmed: Boolean(confirmResult.confirmed),
        reason: confirmResult.reason || (confirmResult.confirmed ? 'ok' : 'unconfirmed'),
        via: confirmResult.via || 'none'
      });

      if (!confirmResult.confirmed) {
        allConfirmed = false;
        broadcastNotification({
          type: 'warning',
          title: '⚠️ Scene Action Unconfirmed',
          message: `Action on ${appliance.name || act.applianceId} could not be confirmed (${confirmResult.reason || 'offline'}).`
        });
      }
    }

    await AutomationRepo.update(id, { lastTriggered: new Date().toISOString() });

    if (allConfirmed) {
      broadcastNotification({
        type: 'info',
        title: 'Scene Activated',
        message: `Automation "${rule.name}" manually triggered successfully.`
      });
    }

    return res.json({
      success: true,
      confirmed: allConfirmed,
      message: `Executed automation: ${rule.name}`,
      results
    });
  } catch (err) {
    console.error('[Automation] runAutomationManual error:', err);
    return res.status(500).json({ success: false, message: 'Failed to execute automation rule', ...(isDev() && { error: err.message }) });
  }
};

// ── Climate Guard (DHT22 Room Automation) Endpoints ──
import {
  getClimateGuardState,
  updateClimateGuardConfig as updateConfig
} from '../services/automationEngine.js';

export const getClimateGuard = async (req, res) => {
  try {
    return res.json({ success: true, data: getClimateGuardState() });
  } catch (err) {
    console.error('[Automation] getClimateGuard error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve Climate Guard state', ...(isDev() && { error: err.message }) });
  }
};

export const updateClimateGuard = async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ success: false, message: 'Invalid Climate Guard payload.' });
    }

    const sanitized = {};
    if (body.isEnabled !== undefined) {
      if (typeof body.isEnabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'isEnabled must be a boolean.' });
      }
      sanitized.isEnabled = body.isEnabled;
    }
    if (body.notifyOnTrigger !== undefined) {
      if (typeof body.notifyOnTrigger !== 'boolean') {
        return res.status(400).json({ success: false, message: 'notifyOnTrigger must be a boolean.' });
      }
      sanitized.notifyOnTrigger = body.notifyOnTrigger;
    }
    if (body.highThreshold !== undefined) {
      const val = Number(body.highThreshold);
      if (Number.isNaN(val) || val < 10 || val > 50) {
        return res.status(400).json({ success: false, message: 'highThreshold must be between 10 and 50.' });
      }
      sanitized.highThreshold = val;
    }
    if (body.lowThreshold !== undefined) {
      const val = Number(body.lowThreshold);
      if (Number.isNaN(val) || val < 5 || val > 40) {
        return res.status(400).json({ success: false, message: 'lowThreshold must be between 5 and 40.' });
      }
      sanitized.lowThreshold = val;
    }
    if (body.targetCoolTemp !== undefined) {
      const val = Number(body.targetCoolTemp);
      if (Number.isNaN(val) || val < 16 || val > 30) {
        return res.status(400).json({ success: false, message: 'targetCoolTemp must be between 16 and 30.' });
      }
      sanitized.targetCoolTemp = val;
    }
    if (body.targetWarmTemp !== undefined) {
      const val = Number(body.targetWarmTemp);
      if (Number.isNaN(val) || val < 16 || val > 30) {
        return res.status(400).json({ success: false, message: 'targetWarmTemp must be between 16 and 30.' });
      }
      sanitized.targetWarmTemp = val;
    }
    if (body.cooldownSeconds !== undefined) {
      const val = Number(body.cooldownSeconds);
      if (Number.isNaN(val) || val < 10 || val > 3600) {
        return res.status(400).json({ success: false, message: 'cooldownSeconds must be between 10 and 3600.' });
      }
      sanitized.cooldownSeconds = val;
    }
    if (body.highAction !== undefined) {
      if (!['turn_on_ac', 'none'].includes(body.highAction)) {
        return res.status(400).json({ success: false, message: 'Invalid highAction.' });
      }
      sanitized.highAction = body.highAction;
    }
    if (body.lowAction !== undefined) {
      if (!['turn_off_ac', 'eco_warm', 'none'].includes(body.lowAction)) {
        return res.status(400).json({ success: false, message: 'Invalid lowAction.' });
      }
      sanitized.lowAction = body.lowAction;
    }

    const updated = updateConfig(sanitized);
    return res.json({ success: true, message: 'Climate Guard settings updated', data: updated });
  } catch (err) {
    console.error('[Automation] updateClimateGuard error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update Climate Guard settings', ...(isDev() && { error: err.message }) });
  }
};
