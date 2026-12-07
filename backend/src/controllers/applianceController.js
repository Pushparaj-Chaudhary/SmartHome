import { v4 as uuidv4 } from 'uuid';
import { ApplianceRepo, DeviceRepo } from '../models/repo.js';
import { publishMQTT } from '../services/mqttService.js';
import { broadcastApplianceUpdate } from '../sockets/socketHandler.js';
import { sendAndConfirm } from '../services/controlConfirmation.js';
import { getActiveEspUrl, sendDirectEspCommand } from '../services/esp32LocalBridge.js';
import { isValidId, isSafeString } from '../utils/validation.js';

const isDev = () => process.env.NODE_ENV !== 'production';

export const getAllAppliances = async (req, res) => {
  try {
    const { room, type } = req.query;

    if (room !== undefined && !isSafeString(room)) {
      return res.status(400).json({ success: false, message: 'Invalid query parameter: room' });
    }
    if (type !== undefined && !isSafeString(type)) {
      return res.status(400).json({ success: false, message: 'Invalid query parameter: type' });
    }

    const cleanRoom = room !== undefined ? String(room).trim() : undefined;
    const cleanType = type !== undefined ? String(type).trim() : undefined;

    const filter = {};
    if (cleanRoom && cleanRoom !== 'All') filter.room = cleanRoom;
    if (cleanType && cleanType !== 'all') filter.type = cleanType;

    if (req.user && req.user.role !== 'admin') {
      filter.userId = req.user.id;
    }

    const appliances = await ApplianceRepo.find(filter);
    return res.json({ success: true, count: appliances.length, data: appliances });
  } catch (err) {
    console.error('[Appliances] getAllAppliances error:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch appliances', ...(isDev() && { error: err.message }) });
  }
};

export const getApplianceById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const appliance = await ApplianceRepo.findById(id);
    if (!appliance) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    return res.json({ success: true, data: appliance });
  } catch (err) {
    console.error('[Appliances] getApplianceById error:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving appliance', ...(isDev() && { error: err.message }) });
  }
};

export const createAppliance = async (req, res) => {
  try {
    const { name, type, room, deviceId, features, energyRating } = req.body;
    if (!name || !type || !room) {
      return res.status(400).json({ success: false, message: 'Appliance name, type, and room are required.' });
    }

    if (deviceId && !isValidId(deviceId)) {
      return res.status(400).json({ success: false, message: 'Invalid device ID format.' });
    }

    const assignedDeviceId = deviceId || 'esp32-node-01';
    const id = `${type}-${uuidv4().substring(0, 8)}`;

    // Default state templates according to appliance type
    const defaultState = {};
    if (type === 'light') {
      defaultState.power = false;
      defaultState.brightness = 70;
      defaultState.colorTemp = 3500;
      defaultState.color = '#3b82f6';
    } else if (type === 'fan') {
      defaultState.power = false;
      defaultState.speed = 50;
      defaultState.preset = 'Medium';
      defaultState.direction = 'forward';
    } else if (type === 'ac') {
      defaultState.power = false;
      defaultState.temperature = 24;
      defaultState.targetTemperature = 24;
      defaultState.mode = 'cool';
      defaultState.fanSpeed = 'auto';
      defaultState.swing = false;
    } else if (type === 'refrigerator') {
      defaultState.power = true;
      defaultState.fridgeTemp = 4.0;
      defaultState.freezerTemp = -18.0;
      defaultState.targetFridgeTemp = 4.0;
      defaultState.targetFreezerTemp = -18.0;
      defaultState.coolingMode = 'optimal';
      defaultState.doorOpen = false;
    } else if (type === 'washing_machine') {
      defaultState.power = false;
      defaultState.status = 'idle';
      defaultState.program = 'Cotton Eco';
      defaultState.spinSpeed = 1000;
      defaultState.progress = 0;
      defaultState.remainingMinutes = 0;
      defaultState.cycleStage = 'Ready';
    } else if (type === 'tv') {
      defaultState.power = false;
      defaultState.volume = 20;
      defaultState.isMuted = false;
      defaultState.channel = 1;
      defaultState.source = 'HDMI 1';
    }

    // Convert type to hyphenated slug for MQTT topics (e.g. washing_machine → washing-machine)
    const topicType = type.replace(/_/g, '-');
    const commandTopic = `smarthome/${assignedDeviceId}/${topicType}/${id}/command`;
    const stateTopic = `smarthome/${assignedDeviceId}/${topicType}/${id}/state`;

    const newAppliance = {
      id,
      userId: req.user ? req.user.id : 'user-001',
      name: String(name).trim(),
      type: String(type).trim(),
      room: String(room).trim(),
      deviceId: assignedDeviceId,
      features: features || {},
      reportedState: { ...defaultState, lastUpdated: new Date().toISOString() },
      desiredState: { ...defaultState },
      topicConfig: { commandTopic, stateTopic },
      energyRating: Number(energyRating) || (type === 'ac' ? 1200 : type === 'washing_machine' ? 800 : 40)
    };

    const saved = await ApplianceRepo.create(newAppliance);
    broadcastApplianceUpdate(saved);

    return res.status(201).json({ success: true, message: 'Appliance added successfully', data: saved });
  } catch (err) {
    console.error('[Appliances] createAppliance error:', err);
    return res.status(500).json({ success: false, message: 'Failed to create appliance', ...(isDev() && { error: err.message }) });
  }
};

export const updateAppliance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const { name, room, deviceId, features, energyRating } = req.body;
    if (deviceId && !isValidId(deviceId)) {
      return res.status(400).json({ success: false, message: 'Invalid device ID format.' });
    }

    const existing = await ApplianceRepo.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && existing.userId && existing.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    const updates = {};
    if (name) updates.name = String(name).trim();
    if (room) updates.room = String(room).trim();
    if (deviceId) {
      updates.deviceId = deviceId;
      const topicTypeSlug = existing.type.replace(/_/g, '-');
      updates.topicConfig = {
        commandTopic: `smarthome/${deviceId}/${topicTypeSlug}/${id}/command`,
        stateTopic: `smarthome/${deviceId}/${topicTypeSlug}/${id}/state`
      };
    }
    if (features) updates.features = { ...existing.features, ...features };
    if (energyRating !== undefined) updates.energyRating = Number(energyRating);

    const updated = await ApplianceRepo.update(id, updates);
    broadcastApplianceUpdate(updated);

    return res.json({ success: true, message: 'Appliance updated', data: updated });
  } catch (err) {
    console.error('[Appliances] updateAppliance error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update appliance', ...(isDev() && { error: err.message }) });
  }
};

export const deleteAppliance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const existing = await ApplianceRepo.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && existing.userId && existing.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    const result = await ApplianceRepo.delete(id);
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }
    return res.json({ success: true, message: 'Appliance removed successfully' });
  } catch (err) {
    console.error('[Appliances] deleteAppliance error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete appliance', ...(isDev() && { error: err.message }) });
  }
};

export const controlAppliance = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const { action = 'set', ...commandPayload } = req.body;
    const wait = req.query.wait === 'true';

    const appliance = await ApplianceRepo.findById(id);
    if (!appliance) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    if (wait) {
      const result = await sendAndConfirm(id, commandPayload, { timeoutMs: 4000 });
      if (!result.confirmed) {
        return res.status(503).json({
          success: false,
          confirmed: false,
          reason: result.reason || 'offline',
          message: result.error || 'Appliance failed to confirm command',
          ...(isDev() && { error: result.error })
        });
      }
      return res.json({
        success: true,
        confirmed: true,
        via: result.via,
        data: result.appliance
      });
    }

    // Fire and confirm asynchronously
    sendAndConfirm(id, commandPayload).catch((err) => {
      console.warn(`[Control Async] Command for ${id} notice:`, err.message);
    });

    return res.json({
      success: true,
      message: 'Command dispatched to appliance',
      desiredState: { ...appliance.desiredState, ...commandPayload }
    });
  } catch (err) {
    console.error('[Appliances] controlAppliance error:', err);
    return res.status(500).json({ success: false, message: 'Control command failed', ...(isDev() && { error: err.message }) });
  }
};

export const getApplianceStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const appliance = await ApplianceRepo.findById(id);
    if (!appliance) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    return res.json({
      success: true,
      data: {
        id: appliance.id,
        name: appliance.name,
        reportedState: appliance.reportedState,
        desiredState: appliance.desiredState,
        isSynchronized: JSON.stringify(appliance.reportedState.power) === JSON.stringify(appliance.desiredState.power)
      }
    });
  } catch (err) {
    console.error('[Appliances] getApplianceStatus error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve appliance status', ...(isDev() && { error: err.message }) });
  }
};
