import mqtt from 'mqtt';
import EventEmitter from 'events';
import crypto from 'crypto';
import { ApplianceRepo, DeviceRepo, IRRepo, SensorRepo } from '../models/repo.js';
import {
  broadcastApplianceUpdate,
  broadcastDeviceStatus,
  broadcastIRLearningEvent,
  broadcastNotification,
  broadcastSensorReading
} from '../sockets/socketHandler.js';
import { evaluateTemperature } from './automationEngine.js';
import { recordClimateTelemetry } from './telemetryCache.js';
import { recordEspMqttAvailability, recordEspMqttActivity } from './devicePresence.js';
import { endIRLearningSession, registerEsp32Ip } from './esp32LocalBridge.js';
import { validatePowerReading, recordMeasuredPowerReading, SENSOR_APPLIANCE_MAP } from './energyService.js';

export const mqttEvents = new EventEmitter();

let client = null;
let isConnected = false;

export const isMqttConnected = () => isConnected;

export const initMQTT = () => {
  const isOfflineMode = process.env.OFFLINE_MODE !== 'false';
  let brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://127.0.0.1:1883';

  if (isOfflineMode) {
    const isLocal = brokerUrl.includes('127.0.0.1') || brokerUrl.includes('localhost');
    if (!isLocal) {
      console.warn(`[MQTT] Warning: OFFLINE_MODE is enabled. Ignoring non-local MQTT_BROKER_URL (${brokerUrl}) and forcing mqtt://127.0.0.1:1883`);
      brokerUrl = 'mqtt://127.0.0.1:1883';
    }
  }

  const clientId = `smarthome-backend-${crypto.randomBytes(3).toString('hex')}`;
  const backendUser = (process.env.MQTT_BACKEND_USER || '').trim();
  const backendPass = (process.env.MQTT_BACKEND_PASS || '').trim();
  console.log(`[MQTT] Offline Mode: ${isOfflineMode ? 'ENABLED (Local Aedes Broker Only)' : 'Disabled'}`);
  console.log(`[MQTT] Connecting to broker at ${brokerUrl} as ${clientId}...`);

  client = mqtt.connect(brokerUrl, {
    clientId,
    username: backendUser,
    password: backendPass,
    clean: true,
    connectTimeout: 5000,
    reconnectPeriod: 5000
  });

  client.on('connect', () => {
    isConnected = true;
    console.log(`[MQTT] Connected successfully to broker: ${brokerUrl}`);

    const subscriptions = [
      'smarthome/+/status',
      'smarthome/+/availability',
      'smarthome/+/+/+/state',
      'smarthome/+/ir/learn/result',
      'smarthome/+/ir/send/result',
      'smarthome/+/sensors/+/data'
    ];

    subscriptions.forEach((topic) => {
      client.subscribe(topic, { qos: 1 }, (err) => {
        if (err) console.error(`[MQTT] Failed to subscribe to ${topic}:`, err.message);
        else console.log(`[MQTT] Subscribed to topic: ${topic}`);
      });
    });
  });

  let lastMqttWarn = 0;
  client.on('error', (err) => {
    const now = Date.now();
    if (now - lastMqttWarn > 30000) {
      lastMqttWarn = now;
      console.warn(`[MQTT] Broker notice (${brokerUrl}): ${err.message}`);
    }
    isConnected = false;
  });

  client.on('offline', () => {
    if (isConnected) {
      console.log(`[MQTT] Broker at ${brokerUrl} went offline.`);
    }
    isConnected = false;
  });

  client.on('message', handleIncomingMqttMessage);
};

export const handleIncomingMqttMessage = async (topic, message) => {
  try {
    const msgStr = message.toString();
    let payload;
    try {
      payload = JSON.parse(msgStr);
    } catch (_) {
      payload = { raw: msgStr };
    }

    const parts = topic.split('/');
    const deviceId = parts[1];

      // Track ESP32 hardware presence via MQTT activity
      recordEspMqttActivity(deviceId);

      // 1. Device Availability Topic (LWT): smarthome/<deviceId>/availability
      if (parts[2] === 'availability') {
        const status = msgStr.trim().toLowerCase() === 'online' ? 'online' : 'offline';
        recordEspMqttAvailability(status, deviceId);
        try {
          await DeviceRepo.updateStatus(deviceId, status);
        } catch (dbErr) {
          console.warn(`[MQTT] Notice updating device status for ${deviceId}: ${dbErr.message}`);
        }
        broadcastDeviceStatus({ id: deviceId, connectionStatus: status });
        mqttEvents.emit('availability', { deviceId, status });
        return;
      }

      // 2. Node Status Topic: smarthome/<deviceId>/status
      if (parts[2] === 'status') {
        recordEspMqttAvailability('online', deviceId);
        try {
          await DeviceRepo.updateStatus(deviceId, 'online');
          if (payload.ip || payload.ap_ip) {
            const ipToRegister = payload.ip || payload.ap_ip;
            registerEsp32Ip(ipToRegister, deviceId);
            await DeviceRepo.update(deviceId, {
              ipAddress: ipToRegister,
              firmwareVersion: payload.firmware || 'v3.2.0-offline',
              lastSeen: new Date().toISOString()
            });
          }
        } catch (dbErr) {
          console.warn(`[MQTT] Notice updating device status on ${deviceId}: ${dbErr.message}`);
        }
        broadcastDeviceStatus({ id: deviceId, connectionStatus: 'online', details: payload });
        return;
      }

      // 3. Sensor Data Topic: smarthome/<deviceId>/sensors/<applianceId>/data
      if (parts[2] === 'sensors' && parts[4] === 'data') {
        const applianceId = parts[3];

        // 3a. INA219 DC Power Sensor Telemetry: smarthome/<deviceId>/sensors/power-<node>/data
        if (
          applianceId.startsWith('power-') ||
          (payload && payload.voltage !== undefined && (payload.current_mA !== undefined || payload.current !== undefined))
        ) {
          const validated = validatePowerReading(payload);
          if (!validated) {
            console.warn(`[MQTT] Invalid power reading ignored on ${topic}:`, payload);
            return;
          }

          const targetApplianceId =
            SENSOR_APPLIANCE_MAP[applianceId] ||
            (applianceId === 'fan-001' || applianceId === 'washer-001'
              ? applianceId
              : applianceId.startsWith('power-')
              ? applianceId.replace('power-', '')
              : applianceId);

          recordMeasuredPowerReading({
            nodeId: deviceId,
            sensorId: applianceId,
            applianceId: targetApplianceId,
            ...validated
          });

          const readingData = {
            id: `reading-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            sensorType: 'measured_dc_appliance',
            nodeId: deviceId,
            applianceId: targetApplianceId,
            sensorId: applianceId,
            readingValue: +(validated.power_mW / 1000).toFixed(3),
            voltage: validated.voltage,
            current_mA: validated.current_mA,
            power_mW: validated.power_mW,
            unit: 'W',
            energySource: 'measured_dc_appliance',
            timestamp: validated.timestamp
          };

          try {
            await SensorRepo.create(readingData);
          } catch (dbErr) {
            console.warn(`[MQTT] Notice saving power reading: ${dbErr.message}`);
          }
          broadcastSensorReading(readingData);
          return;
        }

        if (payload.temperature !== undefined || payload.humidity !== undefined) {
          recordClimateTelemetry({
            temperature: payload.temperature,
            humidity: payload.humidity,
            unit: payload.unit || '°C',
            zone: payload.zone || 'Bedroom',
            deviceId,
            applianceId
          });
        }

        const readingData = {
          id: `reading-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          sensorType: payload.sensorType || 'ambient_sensor',
          applianceId,
          readingValue: payload.temperature !== undefined ? payload.temperature : (payload.value || 0),
          temperature: payload.temperature,
          humidity: payload.humidity,
          unit: payload.unit || '°C',
          timestamp: new Date().toISOString()
        };

        try {
          await SensorRepo.create(readingData);
        } catch (dbErr) {
          console.warn(`[MQTT] Notice saving climate sensor reading: ${dbErr.message}`);
        }
        broadcastSensorReading(readingData);

        if (payload.temperature !== undefined) {
          await evaluateTemperature({
            temperature: payload.temperature,
            humidity: payload.humidity,
            unit: payload.unit || '°C',
            zone: payload.zone || 'Bedroom',
            source: 'ESP32-MQTT'
          });
        }
        return;
      }

      // 4. IR Learning Result Topic: smarthome/<deviceId>/ir/learn/result
      if (parts[2] === 'ir' && parts[3] === 'learn' && parts[4] === 'result') {
        endIRLearningSession();
        if (payload.success) {
          const rawTimings = Array.isArray(payload.rawTimings) ? payload.rawTimings : [];
          const isUnknown = !payload.protocol || payload.protocol === 'UNKNOWN';
          if ((isUnknown && rawTimings.length < 20) || (payload.bits === 0 && rawTimings.length < 10)) {
            console.log(`[MQTT] Ignored stray IR noise result (protocol=${payload.protocol}, timings=${rawTimings.length})`);
            return;
          }
          const isPowerOff =
            payload.buttonType === 'power_off' ||
            (payload.buttonName && payload.buttonName.toLowerCase() === 'power off');
          const isPowerOnOrGeneral =
            payload.buttonType === 'power' ||
            (payload.buttonName && payload.buttonName.toLowerCase() === 'power');

          const codePayload = {
            protocol: payload.protocol || 'NEC',
            bits: payload.bits || 32,
            data: payload.data || (payload.acState ? `0x${payload.acState.slice(0, 16)}` : '0x0'),
            ...(payload.acState
              ? {
                  acState: payload.acState,
                  stateBytes: payload.stateBytes ? Number(payload.stateBytes) : payload.acState.length / 2
                }
              : {}),
            rawTimings
          };

          const existingCmds = await IRRepo.findByAppliance(payload.applianceId || 'ac-001');
          const existingPowerCmd = existingCmds.find(
            (c) => c.buttonType === 'power' || c.buttonName.toLowerCase() === 'power'
          );

          let newCmd;
          if (isPowerOff && existingPowerCmd) {
            newCmd = {
              ...existingPowerCmd,
              powerOff: codePayload,
              lastTested: new Date().toISOString()
            };
          } else if (isPowerOnOrGeneral && existingPowerCmd) {
            newCmd = {
              ...existingPowerCmd,
              ...codePayload,
              powerOn: codePayload,
              lastTested: new Date().toISOString()
            };
          } else {
            newCmd = {
              id: `ir-${payload.applianceId || 'custom'}-${Date.now().toString(36)}`,
              applianceId: payload.applianceId || 'ac-001',
              buttonName: payload.buttonName || 'Custom Button',
              buttonType: payload.buttonType || 'custom',
              ...codePayload,
              ...(isPowerOnOrGeneral ? { powerOn: codePayload } : {}),
              ...(isPowerOff ? { powerOff: codePayload } : {}),
              isLearned: true,
              lastTested: new Date().toISOString()
            };
          }
          let saved = newCmd;
          try {
            saved = await IRRepo.save(newCmd);
          } catch (dbErr) {
            console.warn(`[MQTT] Notice saving learned IR code: ${dbErr.message}`);
          }
          broadcastIRLearningEvent('learned', {
            success: true,
            requestId: payload.requestId,
            command: saved,
            message: `Learned IR signal for ${saved.buttonName}`
          });
          broadcastNotification({
            type: 'success',
            title: 'IR Code Captured',
            message: `Remote button '${saved.buttonName}' captured successfully!`
          });
        } else {
          broadcastIRLearningEvent('failed', {
            requestId: payload.requestId,
            error: payload.error || 'Learning timed out or was cancelled'
          });
          broadcastNotification({
            type: 'warning',
            title: 'IR Learning Incomplete',
            message: payload.error || 'No IR signal was detected in the 15-second window.'
          });
        }
        return;
      }

      // 5. Appliance State Synchronization: smarthome/<deviceId>/<type>/<applianceId>/state
      if (parts[4] === 'state') {
        const applianceType = parts[2];
        const applianceId = parts[3];

        try {
          const existing = await ApplianceRepo.findById(applianceId);
          if (existing) {
            const updated = await ApplianceRepo.update(applianceId, {
              reportedState: {
                ...existing.reportedState,
                ...payload,
                lastUpdated: new Date().toISOString()
              }
            });
            if (updated) {
              broadcastApplianceUpdate(updated);
            }
          }
        } catch (dbErr) {
          console.warn(`[MQTT] Notice synchronizing appliance state for ${applianceId}: ${dbErr.message}`);
        }

        // Emit state event for confirmation matching in sendAndConfirm
        mqttEvents.emit('state', { deviceId, applianceId, type: applianceType, state: payload });
        mqttEvents.emit(`state:${applianceId}`, payload);
        mqttEvents.emit(`state:${deviceId}:${applianceId}`, payload);
        return;
      }
    } catch (err) {
      console.error('[MQTT] Message processing error:', err.message);
    }
};

export const publishMQTT = (topic, payload) => {
  if (!client || !isConnected) {
    return false;
  }
  const msg = typeof payload === 'string' ? payload : JSON.stringify(payload);
  client.publish(topic, msg, { qos: 1 }, (err) => {
    if (err) console.error(`[MQTT TX Error] ${topic}:`, err.message);
  });
  return true;
};

export const disconnectMQTT = () => {
  return new Promise((resolve) => {
    if (client) {
      client.end(true, () => {
        isConnected = false;
        resolve();
      });
    } else {
      resolve();
    }
  });
};

export const _setMqttClientForTesting = (mockClient, connected = true) => {
  client = mockClient;
  isConnected = connected;
};

