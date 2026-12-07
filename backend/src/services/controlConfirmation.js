import crypto from 'crypto';
import { ApplianceRepo, IRRepo } from '../models/repo.js';
import { broadcastApplianceUpdate } from '../sockets/socketHandler.js';
import { publishMQTT, isMqttConnected, mqttEvents } from './mqttService.js';
import { sendDirectEspCommand } from './esp32LocalBridge.js';
import { getEspPresence, isEspOnline } from './devicePresence.js';

let directEspSender = sendDirectEspCommand;

export const _setHttpSenderForTesting = (fn) => {
  directEspSender = fn || sendDirectEspCommand;
};

const HARDWARE_KEYS = new Set([
  'power',
  'brightness',
  'speed',
  'direction',
  'forward',
  'preset',
  'status',
  'temperature',
  'targetTemp',
  'targetTemperature',
  'temp',
  'mode',
  'fanSpeed',
  'swing',
  'running',
  'channel',
  'volume',
  'isMuted',
  'source'
]);

export const doesStateMatch = (targetPayload, stateFromEsp) => {
  if (!stateFromEsp || typeof stateFromEsp !== 'object') return false;

  let hasEvaluatedKey = false;

  for (const [key, value] of Object.entries(targetPayload)) {
    if (key === 'requestId' || key === 'action' || key === 'timestamp' || key === 'lastCommand' || key === 'irTrigger') continue;

    let espVal = stateFromEsp[key];
    if (espVal === undefined) {
      if ((key === 'temperature' || key === 'targetTemperature') && stateFromEsp.targetTemp !== undefined) espVal = stateFromEsp.targetTemp;
      else if ((key === 'targetTemp' || key === 'targetTemperature') && stateFromEsp.temperature !== undefined) espVal = stateFromEsp.temperature;
      else if (key === 'temp' && stateFromEsp.temperature !== undefined) espVal = stateFromEsp.temperature;
      else if (key === 'running' && stateFromEsp.power !== undefined) espVal = stateFromEsp.power;
      else if (key === 'power' && stateFromEsp.running !== undefined) espVal = stateFromEsp.running;
    }

    // Ignore client-only metadata properties not reported by the ESP32 hardware
    if (espVal === undefined) {
      if (key === 'mode' || key === 'fanSpeed') {
        continue;
      }
      if (!HARDWARE_KEYS.has(key)) {
        continue;
      }
      return false;
    }

    hasEvaluatedKey = true;

    if (typeof value === 'boolean') {
      if (Boolean(espVal) !== value) return false;
    } else if (typeof value === 'number') {
      if (Number(espVal) !== value) return false;
    } else {
      if (String(espVal).toLowerCase() !== String(value).toLowerCase()) return false;
    }
  }
  return hasEvaluatedKey;
};

const tryMqtt = (appliance, deviceId, payload, timeoutMs) => {
  return new Promise(async (resolve) => {
    let resolved = false;
    const isAc = appliance.type === 'ac';

    const onState = async (reportedState) => {
      if (doesStateMatch(payload, reportedState)) {
        cleanup();
        resolved = true;
        const updated = await ApplianceRepo.update(appliance.id, {
          reportedState: {
            ...appliance.reportedState,
            ...reportedState,
            status: isAc ? 'sent' : (reportedState.status || (reportedState.power ? 'active' : 'idle')),
            lastUpdated: new Date().toISOString()
          }
        });
        if (updated) broadcastApplianceUpdate(updated);

        resolve({
          success: true,
          via: isAc ? 'esp32_ir_tx' : 'mqtt',
          confirmedBy: isAc ? 'esp32_ir_tx' : undefined,
          requestId,
          appliance: updated || appliance
        });
      }
    };

    const timer = setTimeout(() => {
      cleanup();
      if (!resolved) {
        resolve({ success: false, reason: 'timeout' });
      }
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      mqttEvents.off(`state:${appliance.id}`, onState);
    };

    mqttEvents.on(`state:${appliance.id}`, onState);

    let extraIrFields = {};
    if (isAc && payload.power !== undefined) {
      try {
        const irCommands = await IRRepo.findByAppliance(appliance.id);
        const powerCmd = irCommands.find(
          (c) => c.buttonType === 'power' || c.buttonName.toLowerCase() === 'power'
        );
        if (powerCmd) {
          if (payload.power === false) {
            // Prefer separate learned OFF code over derived one (Requirement 2 & 3)
            if (powerCmd.powerOff && (powerCmd.powerOff.acState || powerCmd.powerOff.data)) {
              extraIrFields = {
                protocol: powerCmd.powerOff.protocol,
                bits: powerCmd.powerOff.bits,
                data: powerCmd.powerOff.data,
                acState: powerCmd.powerOff.acState,
                stateBytes: powerCmd.powerOff.stateBytes,
                action: 'off'
              };
            } else {
              extraIrFields = {
                protocol: powerCmd.protocol,
                bits: powerCmd.bits,
                data: powerCmd.data,
                acState: powerCmd.acState,
                stateBytes: powerCmd.stateBytes,
                action: 'off'
              };
            }
          } else {
            // Power ON: use powerOn if learned, else default code with action: 'on'
            if (powerCmd.powerOn && (powerCmd.powerOn.acState || powerCmd.powerOn.data)) {
              extraIrFields = {
                protocol: powerCmd.powerOn.protocol,
                bits: powerCmd.powerOn.bits,
                data: powerCmd.powerOn.data,
                acState: powerCmd.powerOn.acState,
                stateBytes: powerCmd.powerOn.stateBytes,
                action: 'on'
              };
            } else {
              extraIrFields = {
                protocol: powerCmd.protocol,
                bits: powerCmd.bits,
                data: powerCmd.data,
                acState: powerCmd.acState,
                stateBytes: powerCmd.stateBytes,
                action: 'on'
              };
            }
          }
        }
      } catch (_) {}
    }

    const requestId = `req-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const topicType = appliance.type.replace(/_/g, '-');
    const topic = appliance.topicConfig?.commandTopic || `smarthome/${deviceId}/${topicType}/${appliance.id}/command`;

    const msgObj = {
      requestId,
      applianceId: appliance.id,
      action: 'set',
      ...extraIrFields,
      ...payload,
      timestamp: new Date().toISOString()
    };

    const mqttSent = publishMQTT(topic, msgObj);

    if (!mqttSent) {
      cleanup();
      resolved = true;
      resolve({ success: false, reason: 'mqtt_not_sent' });
    }
  });
};

const tryHttp = async (appliance, devType, payload, timeoutMs) => {
  try {
    const isAc = appliance.type === 'ac';
    const httpResult = await directEspSender(devType, payload, { timeoutMs });
    if (httpResult && httpResult.success && httpResult.state) {
      const actualState = httpResult.state;
      const isMatch = doesStateMatch(payload, actualState);

      if (isMatch) {
        const updated = await ApplianceRepo.update(appliance.id, {
          reportedState: {
            ...appliance.reportedState,
            ...actualState,
            lastUpdated: new Date().toISOString()
          }
        });
        if (updated) broadcastApplianceUpdate(updated);

        return {
          success: true,
          via: isAc ? 'esp32_ir_tx' : 'http',
          confirmedBy: isAc ? 'esp32_ir_tx' : undefined,
          appliance: updated || appliance
        };
      }
    }
    return { success: false, reason: 'no_match' };
  } catch (err) {
    return { success: false, reason: 'error', error: err.message };
  }
};

export const sendAndConfirm = async (applianceId, payload, { timeoutMs = 5000 } = {}) => {
  const appliance = await ApplianceRepo.findById(applianceId);
  if (!appliance) {
    throw new Error(`Appliance with id '${applianceId}' not found`);
  }

  // Treat a payload whose only keys are metadata (e.g. lastCommand) as a validation error instead of auto-confirming
  const stateKeys = Object.keys(payload || {}).filter((k) => HARDWARE_KEYS.has(k));
  if (stateKeys.length === 0) {
    return {
      confirmed: false,
      reason: 'validation_error',
      via: 'none',
      error: 'Validation error: Payload contains only metadata without controllable state properties',
      appliance
    };
  }

  const deviceId = appliance.deviceId || 'esp32-node-01';
  const presence = getEspPresence(deviceId);
  const espOnline = presence.isOnline ?? isEspOnline(deviceId);
  const mqttOnline = isMqttConnected();

  // Fast-fail if the specific ESP32 node for this appliance is offline
  if (!espOnline) {
    return {
      confirmed: false,
      reason: 'offline',
      via: 'none',
      error: `Device offline: ${deviceId} hardware node is unreachable`,
      appliance
    };
  }

  // Update desired state
  const updatedDesired = {
    ...appliance.desiredState,
    ...payload
  };
  await ApplianceRepo.update(applianceId, { desiredState: updatedDesired });

  let devType = appliance.type;
  if (devType === 'refrigerator') devType = 'fridge';
  if (devType === 'washing_machine' || devType === 'washing-machine') devType = 'washer';

  const mqttPresenceFresh = Boolean(presence.mqttFresh ?? (presence.via === 'mqtt' || presence.via === 'both'));
  const httpPresenceFresh = Boolean(presence.httpFresh ?? (presence.via === 'http' || presence.via === 'both'));

  const canMqtt = mqttPresenceFresh && mqttOnline;
  const canHttp = httpPresenceFresh;

  // Choose channel order based on fresh presence:
  // if MQTT presence is fresh, try MQTT first; else if HTTP presence is fresh, try HTTP first.
  const channels = [];
  if (canMqtt) {
    channels.push('mqtt');
    if (canHttp) {
      channels.push('http');
    }
  } else if (canHttp) {
    channels.push('http');
    if (canMqtt) {
      channels.push('mqtt');
    }
  }

  const totalBudget = Math.min(timeoutMs, 6000);
  const startTime = Date.now();
  let lastReason = 'timeout';

  for (let i = 0; i < channels.length; i++) {
    const ch = channels[i];
    const isFirstOfTwo = (channels.length === 2 && i === 0);
    const channelBudget = isFirstOfTwo
      ? Math.min(2500, Math.max(50, Math.floor(totalBudget / 2)))
      : Math.max(50, totalBudget - (Date.now() - startTime));

    const isAc = appliance.type === 'ac';

    if (ch === 'mqtt') {
      const mqttResult = await tryMqtt(appliance, deviceId, payload, channelBudget);
      if (mqttResult.success) {
        return {
          confirmed: true,
          via: isAc ? 'esp32_ir_tx' : 'mqtt',
          confirmedBy: isAc ? 'esp32_ir_tx' : undefined,
          requestId: mqttResult.requestId,
          appliance: mqttResult.appliance
        };
      }
      lastReason = mqttResult.reason === 'timeout' ? 'timeout' : (mqttResult.reason || 'timeout');
    } else if (ch === 'http') {
      const httpResult = await tryHttp(appliance, devType, payload, channelBudget);
      if (httpResult.success) {
        return {
          confirmed: true,
          via: isAc ? 'esp32_ir_tx' : 'http',
          confirmedBy: isAc ? 'esp32_ir_tx' : undefined,
          appliance: httpResult.appliance
        };
      }
      lastReason = httpResult.reason === 'no_match' ? 'failed' : (httpResult.reason || 'timeout');
    }
  }

  return {
    confirmed: false,
    reason: lastReason || 'timeout',
    via: 'none',
    error: 'Command was not confirmed by ESP32 hardware',
    appliance
  };
};
