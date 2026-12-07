import { ApplianceRepo, SensorRepo } from '../models/repo.js';
import {
  broadcastApplianceUpdate,
  broadcastNotification,
  broadcastSensorReading,
  getIO
} from '../sockets/socketHandler.js';
import { publishMQTT } from './mqttService.js';
import { sendAndConfirm } from './controlConfirmation.js';

// Default Climate Guard configuration
let climateGuardConfig = {
  isEnabled: false,
  highThreshold: 26.0,   // If room temp >= 26°C, turn AC ON (Cool)
  lowThreshold: 21.0,    // If room temp <= 21°C, turn AC OFF or set to warm eco
  highAction: 'turn_on_ac',
  lowAction: 'turn_off_ac',
  targetCoolTemp: 22,
  targetWarmTemp: 25,
  cooldownSeconds: 60,   // 60s cooldown to prevent rapid command loops
  notifyOnTrigger: false // Do not spam popup toasts for automated background sensor triggers
};

// Current ambient climate state from DHT22 (starts as null to prevent phantom data)
let currentRoomClimate = null;

let lastTriggerTime = 0;
let consecutiveFailures = 0;
const MAX_BACKOFF_SECONDS = 120;

export const getEffectiveCooldown = () => {
  if (consecutiveFailures === 0) return climateGuardConfig.cooldownSeconds;
  return Math.min(
    climateGuardConfig.cooldownSeconds * Math.pow(2, consecutiveFailures),
    MAX_BACKOFF_SECONDS
  );
};

export const _resetAutomationStateForTesting = () => {
  lastTriggerTime = 0;
  consecutiveFailures = 0;
  currentRoomClimate = null;
};

let lastAction = {
  type: 'none',
  timestamp: null,
  description: 'Climate Guard is actively monitoring DHT22 sensor readings.'
};

export const getClimateGuardState = () => {
  return {
    climate: currentRoomClimate,
    config: climateGuardConfig,
    lastAction
  };
};

const CLIMATE_GUARD_KEYS = [
  'isEnabled',
  'highThreshold',
  'lowThreshold',
  'highAction',
  'lowAction',
  'targetCoolTemp',
  'targetWarmTemp',
  'cooldownSeconds',
  'notifyOnTrigger'
];

export const updateClimateGuardConfig = (newSettings = {}) => {
  const safeUpdates = {};
  for (const key of CLIMATE_GUARD_KEYS) {
    if (newSettings && Object.prototype.hasOwnProperty.call(newSettings, key) && newSettings[key] !== undefined) {
      safeUpdates[key] = newSettings[key];
    }
  }

  climateGuardConfig = {
    ...climateGuardConfig,
    ...safeUpdates
  };

  const io = getIO();
  if (io) {
    io.emit('climate:guard:config', climateGuardConfig);
  }

  return climateGuardConfig;
};

/**
 * Evaluates ambient temperature against automated climate control rules.
 * Accepts an object { temperature, humidity, unit, zone, source } or tolerates a bare number defensively.
 * @param {Object|number} reading
 */
export const evaluateTemperature = async (reading) => {
  if (reading === null || reading === undefined) return;

  const isBareNumber = typeof reading === 'number';
  const rawTemp = isBareNumber ? reading : (reading.temperature !== undefined ? reading.temperature : reading.readingValue);
  const temp = Number(rawTemp);

  if (isNaN(temp)) return;

  const rawHum = isBareNumber ? null : (reading.humidity !== undefined ? reading.humidity : null);
  const humidity = rawHum !== null && !isNaN(Number(rawHum))
    ? Number(rawHum)
    : (currentRoomClimate?.humidity ?? null);

  // 1. Update current room climate
  currentRoomClimate = {
    temperature: +temp.toFixed(1),
    humidity: humidity !== null ? +humidity.toFixed(1) : null,
    unit: (!isBareNumber && reading.unit) || '°C',
    zone: (!isBareNumber && reading.zone) || 'Bedroom',
    source: (!isBareNumber && reading.source) || 'DHT22',
    lastUpdated: new Date().toISOString()
  };

  // Broadcast climate event over WebSockets
  const io = getIO();
  if (io) {
    io.emit('room:climate', currentRoomClimate);
  }

  // Also update ac-001's ambient reading in repo
  try {
    const ac = await ApplianceRepo.findById('ac-001');
    if (ac) {
      await ApplianceRepo.update('ac-001', {
        reportedState: {
          ...ac.reportedState,
          ambientTemp: currentRoomClimate.temperature,
          ambientHumidity: currentRoomClimate.humidity,
          lastUpdated: new Date().toISOString()
        }
      });
    }
  } catch (err) {
    // Non-blocking
  }

  // 2. Check if automation is active
  if (!climateGuardConfig.isEnabled) {
    return;
  }

  const now = Date.now();
  const elapsedSinceLastTrigger = (now - lastTriggerTime) / 1000;
  const effectiveCooldown = getEffectiveCooldown();

  // 3. Condition A: High Room Temperature (>= High Threshold) -> Auto-Cool
  if (temp >= climateGuardConfig.highThreshold) {
    if (elapsedSinceLastTrigger < effectiveCooldown) {
      return; // Within cooldown / back-off period
    }

    const ac = await ApplianceRepo.findById('ac-001');
    if (!ac) return;

    const isAlreadyCooling = ac.reportedState?.power && (ac.reportedState?.temperature === climateGuardConfig.targetCoolTemp || ac.reportedState?.targetTemperature === climateGuardConfig.targetCoolTemp);
    if (!isAlreadyCooling) {
      console.log(`[Automation] 🔥 High Temp Trigger: ${temp}°C >= ${climateGuardConfig.highThreshold}°C. Activating AC.`);
      lastTriggerTime = now;

      // Send only keys the firmware reports back: power, temperature, targetTemperature
      const newAcPayload = {
        power: true,
        temperature: climateGuardConfig.targetCoolTemp,
        targetTemperature: climateGuardConfig.targetCoolTemp
      };

      // Keep desiredState update
      await ApplianceRepo.update('ac-001', {
        desiredState: { ...ac.desiredState, ...newAcPayload }
      });

      // Route through sendAndConfirm()
      const confirmResult = await sendAndConfirm('ac-001', newAcPayload, { timeoutMs: 4000 });

      if (confirmResult.confirmed) {
        consecutiveFailures = 0; // Reset back-off on success
        lastAction = {
          type: 'cooling_activated',
          timestamp: new Date().toISOString(),
          description: `Room reached ${temp}°C. AC automatically powered ON (Cool @ ${climateGuardConfig.targetCoolTemp}°C).`
        };

        if (climateGuardConfig.notifyOnTrigger) {
          broadcastNotification({
            type: 'info',
            title: '🌡️ Auto Climate Guard Activated',
            message: `DHT22 detected ${temp}°C in Bedroom (Limit: ${climateGuardConfig.highThreshold}°C). AC turned ON to cool room.`
          });
        }

        if (io) {
          io.emit('climate:guard:trigger', {
            action: 'turn_on_ac',
            temperature: temp,
            threshold: climateGuardConfig.highThreshold,
            lastAction
          });
        }
      } else {
        consecutiveFailures++; // Increase exponential back-off
        if (climateGuardConfig.notifyOnTrigger) {
          broadcastNotification({
            type: 'warning',
            title: '⚠️ Auto Climate Guard Delivery Failed',
            message: `Failed to dispatch Auto-Cool to ac-001: ${confirmResult.reason || 'unconfirmed'}. Next retry in ${getEffectiveCooldown()}s.`
          });
        }
      }
    }
  }

  // 4. Condition B: Low Room Temperature (<= Low Threshold) -> Auto-Sleep / Eco
  else if (temp <= climateGuardConfig.lowThreshold) {
    if (elapsedSinceLastTrigger < effectiveCooldown) {
      return; // Within cooldown / back-off period
    }

    const ac = await ApplianceRepo.findById('ac-001');
    if (!ac) return;

    // Only take action if AC is currently ON
    if (ac.reportedState?.power) {
      console.log(`[Automation] ❄️ Low Temp Trigger: ${temp}°C <= ${climateGuardConfig.lowThreshold}°C. Turning AC OFF / Standby.`);
      lastTriggerTime = now;

      let newAcPayload = {};
      let actionDesc = '';

      if (climateGuardConfig.lowAction === 'turn_off_ac') {
        newAcPayload = {
          power: false
        };
        actionDesc = `Room cooled to ${temp}°C. AC turned OFF to conserve energy and prevent overcooling.`;
      } else {
        newAcPayload = {
          power: true,
          temperature: climateGuardConfig.targetWarmTemp,
          targetTemperature: climateGuardConfig.targetWarmTemp
        };
        actionDesc = `Room cooled to ${temp}°C. AC set to Eco Warm (${climateGuardConfig.targetWarmTemp}°C).`;
      }

      await ApplianceRepo.update('ac-001', {
        desiredState: { ...ac.desiredState, ...newAcPayload }
      });

      const confirmResult = await sendAndConfirm('ac-001', newAcPayload, { timeoutMs: 4000 });

      if (confirmResult.confirmed) {
        consecutiveFailures = 0; // Reset back-off on success
        lastAction = {
          type: 'cooling_relaxed',
          timestamp: new Date().toISOString(),
          description: actionDesc
        };

        if (climateGuardConfig.notifyOnTrigger) {
          broadcastNotification({
            type: 'info',
            title: '❄️ Auto Climate Guard Notice',
            message: `DHT22 detected ${temp}°C in Bedroom (Limit: ${climateGuardConfig.lowThreshold}°C). AC switched to Standby/Eco.`
          });
        }

        if (io) {
          io.emit('climate:guard:trigger', {
            action: climateGuardConfig.lowAction,
            temperature: temp,
            threshold: climateGuardConfig.lowThreshold,
            lastAction
          });
        }
      } else {
        consecutiveFailures++; // Increase exponential back-off
        if (climateGuardConfig.notifyOnTrigger) {
          broadcastNotification({
            type: 'warning',
            title: '⚠️ Auto Climate Guard Delivery Failed',
            message: `Failed to dispatch Auto-Eco/Off to ac-001: ${confirmResult.reason || 'unconfirmed'}. Next retry in ${getEffectiveCooldown()}s.`
          });
        }
      }
    }
  }
};

export const _resetForTesting = () => {
  currentRoomClimate = null;
  lastTriggerTime = 0;
  lastAction = {
    type: 'none',
    timestamp: null,
    description: 'Climate Guard is actively monitoring DHT22 sensor readings.'
  };
};
