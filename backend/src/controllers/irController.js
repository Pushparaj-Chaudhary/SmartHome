import { IRRepo, ApplianceRepo } from '../models/repo.js';
import { publishMQTT, isMqttConnected } from '../services/mqttService.js';
import { broadcastIRLearningEvent, broadcastNotification, broadcastApplianceUpdate } from '../sockets/socketHandler.js';
import { triggerLocalIRLearn, sendLocalIRCommand, isLocalEspConnected, beginIRLearningSession } from '../services/esp32LocalBridge.js';
import { isValidId } from '../utils/validation.js';

const isDev = () => process.env.NODE_ENV !== 'production';

export const startLearning = async (req, res) => {
  try {
    const { applianceId } = req.params;
    if (!isValidId(applianceId)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const { buttonName, buttonType } = req.body;
    if (!buttonName) {
      return res.status(400).json({ success: false, message: 'buttonName is required' });
    }

    const appliance = await ApplianceRepo.findById(applianceId);
    if (!appliance) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    const deviceId = appliance.deviceId || 'esp32-node-01';
    const requestId = `ir-learn-${Date.now().toString(36)}`;

    beginIRLearningSession({ applianceId, buttonName, buttonType });

    // 1. Publish IR learning request to ESP32
    const mqttTopic = `smarthome/${deviceId}/ir/learn/request`;
    const payload = {
      requestId,
      applianceId,
      buttonName,
      buttonType: buttonType || 'custom',
      timeoutSeconds: 15,
      timestamp: new Date().toISOString()
    };

    const mqttSent = publishMQTT(mqttTopic, payload);

    // 2. Direct local HTTP call ONLY if MQTT is not available (avoids 2.5s network timeouts when MQTT is active)
    let localTriggered = false;
    if (!mqttSent) {
      localTriggered = await triggerLocalIRLearn(applianceId, buttonName, buttonType);
    }

    // 3. Broadcast learning initiated to web UI
    broadcastIRLearningEvent('listening', {
      applianceId,
      buttonName,
      buttonType,
      deviceId,
      timeoutSeconds: 15
    });

    if (!isMqttConnected() && !isLocalEspConnected() && !localTriggered) {
      broadcastNotification({
        type: 'warning',
        title: 'ESP32 Not Reachable',
        message: 'ESP32 is offline. Check your Wi-Fi network or ESP32 hotspot connection.'
      });
      broadcastIRLearningEvent('learned', {
        success: false,
        error: 'ESP32 is offline. Check your Wi-Fi network or ESP32 hotspot connection.'
      });
    }

    return res.json({
      success: true,
      message: `ESP32 is now in IR Learning Mode for "${buttonName}". Aim physical remote and press the button.`,
      requestId
    });
  } catch (err) {
    console.error('[IR] startLearning error:', err);
    return res.status(500).json({ success: false, message: 'Failed to initiate IR learning', ...(isDev() && { error: err.message }) });
  }
};

export const getCommandsByAppliance = async (req, res) => {
  try {
    const { applianceId } = req.params;
    if (!isValidId(applianceId)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const appliance = await ApplianceRepo.findById(applianceId);
    if (!appliance) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    const commands = await IRRepo.findByAppliance(applianceId);
    return res.json({ success: true, count: commands.length, data: commands });
  } catch (err) {
    console.error('[IR] getCommandsByAppliance error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve commands', ...(isDev() && { error: err.message }) });
  }
};

export const saveCommand = async (req, res) => {
  try {
    const { applianceId } = req.params;
    if (!isValidId(applianceId)) {
      return res.status(400).json({ success: false, message: 'Invalid appliance ID format.' });
    }

    const { buttonName, buttonType, protocol, bits, data, rawTimings, acState, stateBytes, powerOn, powerOff } = req.body;
    if (!buttonName || (!data && !acState && !powerOn && !powerOff)) {
      return res.status(400).json({ success: false, message: 'buttonName and IR data are required.' });
    }

    const appliance = await ApplianceRepo.findById(applianceId);
    if (!appliance) {
      return res.status(404).json({ success: false, message: 'Appliance not found' });
    }

    if (req.user && req.user.role !== 'admin' && appliance.userId && appliance.userId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this appliance' });
    }

    const id = `ir-${applianceId}-${Date.now().toString(36)}`;
    const newCommand = {
      id,
      userId: req.user ? req.user.id : 'user-001',
      applianceId,
      buttonName,
      buttonType: buttonType || 'custom',
      protocol: protocol || powerOn?.protocol || powerOff?.protocol || 'NEC',
      bits: Number(bits) || powerOn?.bits || powerOff?.bits || 32,
      data: data || powerOn?.data || powerOff?.data || (acState ? `0x${acState.slice(0, 16)}` : '0x0'),
      ...(acState ? { acState, stateBytes: stateBytes ? Number(stateBytes) : acState.length / 2 } : {}),
      ...(powerOn ? { powerOn } : {}),
      ...(powerOff ? { powerOff } : {}),
      rawTimings: rawTimings || powerOn?.rawTimings || powerOff?.rawTimings || [],
      isLearned: true,
      lastTested: new Date().toISOString()
    };

    const saved = await IRRepo.save(newCommand);
    return res.status(201).json({ success: true, message: 'IR command saved', data: saved });
  } catch (err) {
    console.error('[IR] saveCommand error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save IR command', ...(isDev() && { error: err.message }) });
  }
};

export const updateCommand = async (req, res) => {
  try {
    const { commandId } = req.params;
    if (!isValidId(commandId)) {
      return res.status(400).json({ success: false, message: 'Invalid command ID format.' });
    }

    const existing = await IRRepo.findById(commandId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Command not found' });
    }

    const appliance = await ApplianceRepo.findById(existing.applianceId);
    if (req.user && req.user.role !== 'admin') {
      const ownerId = existing.userId || (appliance && appliance.userId);
      if (ownerId && ownerId !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this command' });
      }
    }

    const { buttonName, buttonType, protocol, bits, data, rawTimings, acState, stateBytes, powerOn, powerOff } = req.body;

    const updated = await IRRepo.save({
      ...existing,
      buttonName: buttonName || existing.buttonName,
      buttonType: buttonType || existing.buttonType,
      protocol: protocol || existing.protocol,
      bits: bits !== undefined ? Number(bits) : existing.bits,
      data: data || existing.data,
      acState: acState !== undefined ? acState : existing.acState,
      stateBytes: stateBytes !== undefined ? Number(stateBytes) : existing.stateBytes,
      rawTimings: rawTimings || existing.rawTimings,
      ...(powerOn !== undefined ? { powerOn } : (existing.powerOn ? { powerOn: existing.powerOn } : {})),
      ...(powerOff !== undefined ? { powerOff } : (existing.powerOff ? { powerOff: existing.powerOff } : {})),
      lastTested: new Date().toISOString()
    });

    return res.json({ success: true, message: 'IR command updated', data: updated });
  } catch (err) {
    console.error('[IR] updateCommand error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update IR command', ...(isDev() && { error: err.message }) });
  }
};

export const deleteCommand = async (req, res) => {
  try {
    const { commandId } = req.params;
    if (!isValidId(commandId)) {
      return res.status(400).json({ success: false, message: 'Invalid command ID format.' });
    }

    const existing = await IRRepo.findById(commandId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Command not found' });
    }

    const appliance = await ApplianceRepo.findById(existing.applianceId);
    if (req.user && req.user.role !== 'admin') {
      const ownerId = existing.userId || (appliance && appliance.userId);
      if (ownerId && ownerId !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this command' });
      }
    }

    const result = await IRRepo.delete(commandId);
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: 'Command not found' });
    }
    return res.json({ success: true, message: 'IR command deleted' });
  } catch (err) {
    console.error('[IR] deleteCommand error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete IR command', ...(isDev() && { error: err.message }) });
  }
};

export const sendCommand = async (req, res) => {
  try {
    const { commandId } = req.params;
    if (!isValidId(commandId)) {
      return res.status(400).json({ success: false, message: 'Invalid command ID format.' });
    }

    const command = await IRRepo.findById(commandId);
    if (!command) {
      return res.status(404).json({ success: false, message: 'Command not found' });
    }

    const appliance = await ApplianceRepo.findById(command.applianceId);
    if (req.user && req.user.role !== 'admin') {
      const ownerId = command.userId || (appliance && appliance.userId);
      if (ownerId && ownerId !== req.user.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: You do not have access to this command' });
      }
    }

    const deviceId = appliance ? appliance.deviceId : 'esp32-node-01';

    const { action, power } = req.body || {};
    const isPowerBtn = command.buttonType === 'power' || command.buttonName.toLowerCase() === 'power';

    let targetPower;
    if (isPowerBtn) {
      if (power !== undefined) targetPower = Boolean(power);
      else if (action === 'off') targetPower = false;
      else if (action === 'on') targetPower = true;
      else targetPower = !Boolean(appliance?.reportedState?.power);
    }

    let selectedCode = command;
    let effectiveAction = action;

    if (isPowerBtn) {
      if (targetPower === false) {
        effectiveAction = 'off';
        if (command.powerOff && (command.powerOff.acState || command.powerOff.data)) {
          selectedCode = command.powerOff;
        }
      } else {
        effectiveAction = 'on';
        if (command.powerOn && (command.powerOn.acState || command.powerOn.data)) {
          selectedCode = command.powerOn;
        }
      }
    }

    const requestId = `ir-tx-${Date.now().toString(36)}`;
    const topic = `smarthome/${deviceId}/ir/send/request`;

    const payload = {
      requestId,
      applianceId: command.applianceId,
      buttonName: command.buttonName,
      protocol: selectedCode.protocol || command.protocol,
      bits: selectedCode.bits || command.bits,
      data: selectedCode.data || command.data,
      rawTimings: selectedCode.rawTimings || command.rawTimings,
      ...(selectedCode.acState || command.acState
        ? {
            acState: selectedCode.acState || command.acState,
            stateBytes: selectedCode.stateBytes || command.stateBytes
          }
        : {}),
      ...(isPowerBtn ? { action: targetPower ? 'on' : 'off', power: targetPower } : (effectiveAction ? { action: effectiveAction } : {})),
      timestamp: new Date().toISOString()
    };

    const mqttSent = publishMQTT(topic, payload);

    // Direct local HTTP blast to ESP32 transmitter ONLY if MQTT is not available
    let acknowledged = mqttSent;
    if (!acknowledged) {
      try {
        acknowledged = await sendLocalIRCommand(
          payload.protocol,
          payload.bits,
          payload.data,
          payload.rawTimings,
          payload.applianceId,
          payload.buttonName,
          payload.acState,
          payload.stateBytes
        );
      } catch (_) {}
    }

    if (!mqttSent && !acknowledged) {
      return res.status(502).json({
        success: false,
        message: 'ESP32 did not acknowledge transmission. Check your Wi-Fi network or ESP32 hotspot connection.'
      });
    }

    // Update appliance's last commanded state (label as "sent", IR gives no feedback)
    if (appliance) {
      const updatedReported = {
        ...appliance.reportedState,
        lastCommand: isPowerBtn ? (targetPower ? 'Power ON' : 'Power OFF') : command.buttonName,
        lastUpdated: new Date().toISOString()
      };
      if (isPowerBtn) {
        updatedReported.power = targetPower;
        updatedReported.status = 'sent';
      }
      const updatedApp = await ApplianceRepo.update(command.applianceId, {
        reportedState: updatedReported
      });
      if (updatedApp) broadcastApplianceUpdate(updatedApp);
    }

    return res.json({
      success: true,
      message: `IR command "${command.buttonName}" transmitted.`,
      requestId,
      command
    });
  } catch (err) {
    console.error('[IR] sendCommand error:', err);
    return res.status(500).json({ success: false, message: 'Failed to send IR command', ...(isDev() && { error: err.message }) });
  }
};
