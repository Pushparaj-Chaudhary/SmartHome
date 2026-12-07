import os from 'os';
import { ApplianceRepo, DeviceRepo, IRRepo } from '../models/repo.js';
import {
  broadcastApplianceUpdate,
  broadcastDeviceStatus,
  broadcastSensorReading,
  broadcastIRLearningEvent,
  broadcastNotification
} from '../sockets/socketHandler.js';
import { recordClimateTelemetry } from './telemetryCache.js';
import { recordEspHttpActivity, recordEspOffline, isEspOnline } from './devicePresence.js';

let bridgeActive = true;
let pollTimer = null;
let isEsp32Online = false;
let activeEspUrl = 'http://192.168.4.1';
let lastSavedCaptureId = null;
let activeLearningSession = null;
let cachedDiscoveredRouterIp = null;
let mqttAutoConfigured = false;

export const beginIRLearningSession = ({ applianceId, buttonName, buttonType } = {}) => {
  activeLearningSession = {
    applianceId: applianceId || 'ac-001',
    buttonName: buttonName || 'Button',
    buttonType: buttonType || 'custom',
    startedAt: Date.now(),
    expiresAt: Date.now() + 20000
  };
};

export const endIRLearningSession = () => {
  activeLearningSession = null;
};

export const getEspHeaders = () => {
  const apiKey = (process.env.ESP32_API_KEY || '').trim();
  return {
    'X-Device-Key': apiKey
  };
};

const deviceIpMap = new Map();

const CANDIDATE_URLS = [
  'http://192.168.137.3',
  'http://192.168.137.19',
  'http://192.168.137.58',
  'http://192.168.1.10',
  'http://192.168.1.125',
  'http://192.168.4.1',
  process.env.ESP32_LOCAL_URL,
  'http://esp32.local',
  'http://esp32-hall.local'
].filter(Boolean);

export const getLocalIps = () => {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
};

export const getHotspotLocalIp = () => {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal && net.address.startsWith('192.168.4.')) {
        return net.address;
      }
    }
  }
  return null;
};

export const getLocalIpForHotspot = () => {
  return getHotspotLocalIp();
};

export const isConnectedToEspHotspot = () => {
  return getLocalIps().some((ip) => ip.startsWith('192.168.4.'));
};

export const getLocalIpForTarget = (targetUrl = '') => {
  if (targetUrl.includes('192.168.4.1')) {
    return getHotspotLocalIp() || '192.168.4.2';
  }
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('192.168.4.')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
};

export const esp32_target = () => {
  if (isConnectedToEspHotspot()) {
    cachedDiscoveredRouterIp = null;
    return 'http://192.168.4.1';
  }
  return cachedDiscoveredRouterIp || process.env.ESP32_LOCAL_URL || 'http://esp32.local';
};

export const registerEsp32Ip = (ip, deviceId = null) => {
  if (!ip || ip === '0.0.0.0' || ip === '127.0.0.1') return;
  if (isConnectedToEspHotspot()) return;

  const url = `http://${ip}`;
  if (deviceId) {
    deviceIpMap.set(deviceId, url);
  }
  if (!CANDIDATE_URLS.includes(url)) {
    CANDIDATE_URLS.unshift(url);
  }
  if (!deviceId || deviceId === 'esp32-node-01') {
    cachedDiscoveredRouterIp = url;
  }
  console.log(`[ESP32 Local Bridge] Discovered ESP32 router IP for ${deviceId || 'node'}: ${url}`);
};

export const getCandidateUrls = () => {
  if (isConnectedToEspHotspot()) return ['http://192.168.4.1'];
  const all = [...deviceIpMap.values(), ...CANDIDATE_URLS];
  if (activeEspUrl && activeEspUrl !== 'http://192.168.4.1') {
    all.unshift(activeEspUrl);
  }
  return Array.from(new Set(all));
};

export const isLocalEspConnected = () => isEspOnline();
export const getActiveEspUrl = () => activeEspUrl;

export const fetchEspStatusDirect = async () => {
  const urlsToTry = getCandidateUrls();
  for (const url of urlsToTry) {
    try {
      const res = await fetch(`${url}/api/status`, {
        method: 'GET',
        headers: getEspHeaders(),
        signal: AbortSignal.timeout(2000)
      });
      if (res.ok) {
        recordEspHttpActivity();
        isEsp32Online = true;
        return await res.json();
      }
    } catch (_) {}
  }
  return null;
};

export const sendDirectEspCommand = async (deviceType, payload = {}, { timeoutMs = 3000 } = {}) => {
  const q = new URLSearchParams();
  q.append('device', deviceType);
  if (payload.power !== undefined) q.append('power', payload.power ? '1' : '0');
  if (payload.speed !== undefined) q.append('speed', String(payload.speed));
  if (payload.direction) q.append('direction', payload.direction);
  if (payload.brightness !== undefined) q.append('brightness', String(payload.brightness));
  const targetTemp = payload.temperature ?? payload.targetTemperature ?? payload.targetTemp;
  if (targetTemp !== undefined) q.append('temp', String(targetTemp));
  if (payload.status) q.append('status', payload.status);

  const urlsToTry = getCandidateUrls();
  for (const url of urlsToTry) {
    try {
      const res = await fetch(`${url}/api/control?${q.toString()}`, {
        method: 'POST',
        headers: getEspHeaders(),
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.ok) {
        recordEspHttpActivity();
        isEsp32Online = true;

        const body = await res.json().catch(() => null);
        // If the ESP32 returned device state fields directly in the control response
        if (body && (body.power !== undefined || body.speed !== undefined || body.brightness !== undefined || body.status !== undefined)) {
          return { success: true, state: body };
        }

        // Otherwise fetch fresh /api/status from the ESP32 to build reportedState from actual response
        const freshStatus = await fetchEspStatusDirect();
        if (freshStatus && freshStatus[deviceType]) {
          return { success: true, state: freshStatus[deviceType] };
        }

        return { success: true, state: body };
      }
    } catch (_) {}
  }
  return { success: false, state: null };
};

export const triggerLocalIRLearn = async (applianceId, buttonName, buttonType) => {
  beginIRLearningSession({ applianceId, buttonName, buttonType });
  const q = new URLSearchParams({
    applianceId: applianceId || 'ac-001',
    buttonName: buttonName || 'Button',
    buttonType: buttonType || 'custom'
  });
  const urlsToTry = getCandidateUrls();
  for (const url of urlsToTry) {
    try {
      const res = await fetch(`${url}/api/ir/learn?${q.toString()}`, {
        method: 'POST',
        headers: getEspHeaders(),
        signal: AbortSignal.timeout(800)
      });
      if (res.ok) {
        recordEspHttpActivity();
        isEsp32Online = true;
        return true;
      }
    } catch (_) {}
  }
  return false;
};

export const sendLocalIRCommand = async (
  protocol,
  bits,
  data,
  rawTimings = [],
  applianceId = '',
  buttonName = '',
  acState = null,
  stateBytes = null
) => {
  const payload = JSON.stringify({
    protocol: protocol || 'NEC',
    bits: Number(bits || 32),
    data: data || (acState ? `0x${acState.slice(0, 16)}` : '0x0'),
    rawTimings: Array.isArray(rawTimings) ? rawTimings : [],
    ...(acState ? { acState, stateBytes: stateBytes ? Number(stateBytes) : acState.length / 2 } : {}),
    ...(applianceId ? { applianceId } : {}),
    ...(buttonName ? { buttonName } : {})
  });
  const urlsToTry = getCandidateUrls();
  for (const url of urlsToTry) {
    try {
      const res = await fetch(`${url}/api/ir/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getEspHeaders() },
        body: payload,
        signal: AbortSignal.timeout(800)
      });
      if (res.ok) {
        recordEspHttpActivity();
        isEsp32Online = true;
        return true;
      }
    } catch (_) {}
  }
  return false;
};

let failedPings = 0;
let isPolling = false;

const processNodeStatusData = async (data, workingUrl) => {
  if (!data || typeof data !== 'object') return;

  const targetNodeId = data.device || (data.assignedRoom === 'Hall & Kitchen' ? 'esp32-node-02' : 'esp32-node-01');

  // 1. Update ESP32 Node Connection Status
  await DeviceRepo.update(targetNodeId, {
    connectionStatus: 'online',
    lastSeen: new Date().toISOString()
  });
  broadcastDeviceStatus({ id: targetNodeId, connectionStatus: 'online' });

  // 2. If node is Node 2 (Hall & Kitchen Suite)
  if (targetNodeId === 'esp32-node-02') {
    // 2a. Hall Normal Light (light-001)
    if (data.light) {
      const updatedLight = await ApplianceRepo.update('light-001', {
        reportedState: {
          power: !!data.light.power,
          brightness: data.light.brightness !== undefined ? data.light.brightness : 85,
          lastUpdated: new Date().toISOString()
        }
      });
      if (updatedLight) broadcastApplianceUpdate(updatedLight);
    }

    // 2b. Family Hub Refrigerator (fridge-001)
    if (data.fridge) {
      const fridgeState = {
        power: !!data.fridge.power,
        lastUpdated: new Date().toISOString()
      };
      if (data.fridge.internalTemp !== undefined) {
        fridgeState.internalTemp = data.fridge.internalTemp;
      }
      const updatedFridge = await ApplianceRepo.update('fridge-001', {
        reportedState: fridgeState
      });
      if (updatedFridge) broadcastApplianceUpdate(updatedFridge);
    }

    // 2c. Washing Machine (washer-001)
    if (data.washer) {
      const updatedWasher = await ApplianceRepo.update('washer-001', {
        reportedState: {
          power: !!data.washer.power,
          status: data.washer.status || 'idle',
          lastUpdated: new Date().toISOString()
        }
      });
      if (updatedWasher) broadcastApplianceUpdate(updatedWasher);
    }
    return;
  }

  // 3. If node is Node 1 (Bedroom Suite)
  // 3a. Master Ceiling Fan (fan-001)
  if (data.fan) {
    const updatedFan = await ApplianceRepo.update('fan-001', {
      reportedState: {
        power: !!data.fan.power,
        speed: data.fan.speed || 0,
        direction: data.fan.direction || 'forward',
        preset: (data.fan.speed <= 33) ? 'Low' : (data.fan.speed <= 66) ? 'Medium' : 'High',
        lastUpdated: new Date().toISOString()
      }
    });
    if (updatedFan) broadcastApplianceUpdate(updatedFan);
  }

  // 3b. Bedroom Normal Light (light-003)
  if (data.light) {
    const updatedLight = await ApplianceRepo.update('light-003', {
      reportedState: {
        power: !!data.light.power,
        brightness: data.light.brightness || 0,
        lastUpdated: new Date().toISOString()
      }
    });
    if (updatedLight) broadcastApplianceUpdate(updatedLight);
  }

  // 3c. Bedside Night Lamp (light-002)
  if (data.night_lamp) {
    const updatedNightLamp = await ApplianceRepo.update('light-002', {
      reportedState: {
        power: !!data.night_lamp.power,
        brightness: data.night_lamp.brightness || 0,
        lastUpdated: new Date().toISOString()
      }
    });
    if (updatedNightLamp) broadcastApplianceUpdate(updatedNightLamp);
  }

  // 3d. Washing Machine (washer-001 fallback if reported on Node 1)
  if (data.washer) {
    const updatedWasher = await ApplianceRepo.update('washer-001', {
      reportedState: {
        power: !!data.washer.power,
        status: data.washer.status || 'idle',
        lastUpdated: new Date().toISOString()
      }
    });
    if (updatedWasher) broadcastApplianceUpdate(updatedWasher);
  }

  // 3e. Smart TV (tv-001)
  if (data.tv) {
    const updatedTv = await ApplianceRepo.update('tv-001', {
      reportedState: {
        power: !!data.tv.power,
        lastUpdated: new Date().toISOString()
      }
    });
    if (updatedTv) broadcastApplianceUpdate(updatedTv);
  }

  // 3f. Inverter Climate AC (ac-001)
  if (data.ac) {
    const acState = {
      power: !!data.ac.power,
      lastUpdated: new Date().toISOString()
    };
    if (data.ac.temp !== undefined) {
      acState.targetTemp = data.ac.temp;
    }
    const updatedAc = await ApplianceRepo.update('ac-001', {
      reportedState: acState
    });
    if (updatedAc) broadcastApplianceUpdate(updatedAc);
  }

  // 3g. Real DHT22 Telemetry (No phantom defaults)
  const hasFiniteTemp = data.sensors && data.sensors.temperature !== null && data.sensors.temperature !== undefined && Number.isFinite(Number(data.sensors.temperature));
  const hasFiniteHum = data.sensors && data.sensors.humidity !== null && data.sensors.humidity !== undefined && Number.isFinite(Number(data.sensors.humidity));

  if (hasFiniteTemp || hasFiniteHum) {
    recordClimateTelemetry({
      temperature: hasFiniteTemp ? Number(data.sensors.temperature) : null,
      humidity: hasFiniteHum ? Number(data.sensors.humidity) : null,
      unit: '°C',
      zone: 'Bedroom',
      source: 'ESP32-HTTP',
      deviceId: 'esp32-node-01'
    });

    broadcastSensorReading({
      sensorType: 'room_temperature',
      applianceId: 'room-001',
      temperature: hasFiniteTemp ? Number(data.sensors.temperature) : null,
      humidity: hasFiniteHum ? Number(data.sensors.humidity) : null,
      readingValue: hasFiniteTemp ? Number(data.sensors.temperature) : null,
      unit: '°C',
      source: 'ESP32-HTTP',
      timestamp: new Date().toISOString()
    });
  }

  // 3h. Process IR remote code ONLY during an active user-initiated IR learning session
  const irData = data.ir;
  if (irData && irData.captureId !== undefined) {
    if (activeLearningSession && Date.now() > activeLearningSession.expiresAt) {
      activeLearningSession = null;
    }

    if (!activeLearningSession) {
      // Silently sync captureId so background IR receiver / EMI noise never triggers notifications or saves
      lastSavedCaptureId = irData.captureId;
    } else if (irData.hasCode && irData.captureId !== lastSavedCaptureId) {
      console.log(`[ESP32 Local Bridge] Learning capture detected (captureId=${irData.captureId}). Fetching /api/ir/captured from ${workingUrl}...`);
      try {
        const capRes = await fetch(`${workingUrl}/api/ir/captured`, {
          headers: getEspHeaders(),
          signal: AbortSignal.timeout(2500)
        });
        if (capRes.ok) {
          const captured = await capRes.json();
          const rawTimings = Array.isArray(captured.rawTimings) ? captured.rawTimings : [];
          const isUnknown = !captured.protocol || captured.protocol === 'UNKNOWN';
          const isZero = !captured.data || captured.data === '0x0';

          // Filter out stray short noise pulses even during an active learning window
          if ((isUnknown && rawTimings.length < 20) || rawTimings.length < 10 || (isZero && rawTimings.length < 20)) {
            console.log(`[ESP32 Local Bridge] Ignored stray IR noise pulse during learning (protocol=${captured.protocol}, timings=${rawTimings.length})`);
            lastSavedCaptureId = irData.captureId;
          } else {
            const session = activeLearningSession;
            activeLearningSession = null;
            lastSavedCaptureId = irData.captureId;

            const savedCommand = await IRRepo.save({
              id: `ir-${session.applianceId || captured.applianceId || 'custom'}-${Date.now().toString(36)}`,
              applianceId: session.applianceId || captured.applianceId || 'ac-001',
              buttonName: session.buttonName || captured.buttonName || 'Captured Button',
              buttonType: session.buttonType || captured.buttonType || 'custom',
              protocol: captured.protocol || 'NEC',
              bits: captured.bits || 32,
              data: captured.data || '0x0',
              rawTimings,
              isLearned: true,
              lastTested: new Date().toISOString()
            });

            broadcastIRLearningEvent('learned', {
              success: true,
              command: savedCommand
            });
            broadcastNotification({
              type: 'success',
              title: 'IR Code Captured!',
              message: `Learned "${savedCommand.buttonName}" (${savedCommand.protocol} ${savedCommand.data}) from physical remote.`
            });
            console.log(`[ESP32 Local Bridge] Successfully saved IR command ${savedCommand.id} (captureId: ${lastSavedCaptureId})`);
          }
        }
      } catch (fetchErr) {
        console.error(`[ESP32 Local Bridge] Error fetching or saving captured IR code:`, fetchErr.message);
      }
    }
  }
};

const pollEsp32Hardware = async () => {
  if (!bridgeActive || isPolling) return;
  isPolling = true;

  let anyReached = false;
  const urlsToTry = getCandidateUrls();

  try {
    for (const targetUrl of urlsToTry) {
      try {
        const res = await fetch(`${targetUrl}/api/status`, {
          method: 'GET',
          headers: getEspHeaders(),
          signal: AbortSignal.timeout(2000)
        });
        if (res.ok) {
          const reachedData = await res.json();
          anyReached = true;
          activeEspUrl = targetUrl;
          recordEspHttpActivity();

          if (!isEsp32Online) {
            isEsp32Online = true;
            console.log(`[ESP32 Local Bridge] Hardware node detected and ONLINE at ${targetUrl}`);
          }

          // Automatically inform ESP32 of host's IP for immediate MQTT push button events
          if (targetUrl.includes('192.168.4.1') && !mqttAutoConfigured) {
            const hostIp = getHotspotLocalIp() || '192.168.4.2';
            fetch(`${targetUrl}/api/mqtt?broker=${hostIp}&port=1883`, {
              method: 'POST',
              headers: getEspHeaders(),
              signal: AbortSignal.timeout(1000)
            })
              .then(() => { mqttAutoConfigured = true; })
              .catch(() => {});
          }

          await processNodeStatusData(reachedData, targetUrl);
        }
      } catch (_) {}
    }

    if (anyReached) {
      failedPings = 0;
    } else {
      failedPings++;
      if (failedPings >= 3 && isEsp32Online) {
        isEsp32Online = false;
        recordEspOffline('http');
        console.log(`[ESP32 Local Bridge] Hardware nodes unreachable.`);
      }
    }
  } catch (err) {
    failedPings++;
    if (failedPings >= 3 && isEsp32Online) {
      isEsp32Online = false;
      recordEspOffline('http');
      console.log(`[ESP32 Local Bridge] Hardware nodes unreachable.`);
    }
  } finally {
    isPolling = false;
  }
};

export const initEsp32LocalBridge = () => {
  console.log(`[ESP32 Local Bridge] Initializing local hardware sync with ${activeEspUrl}...`);
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(pollEsp32Hardware, 1000);
  pollEsp32Hardware();
};
