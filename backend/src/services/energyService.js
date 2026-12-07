import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const getDataDir = () => process.env.ENERGY_DATA_DIR || process.env.DATA_DIR || path.resolve(__dirname, '../../data');
const getTransitionsFile = () => path.resolve(getDataDir(), 'energy_transitions.json');

// 40 days retention window
const RETENTION_MS = 40 * 24 * 60 * 60 * 1000;

// In-memory transition log: Array of { applianceId, power, watts, timestamp }
let powerTransitions = [];

// Cache of latest recorded power state per appliance
const lastRecordedPower = new Map();

// --- INA219 Measured DC Motor Driver Power Telemetry & Integration ---
export const SENSOR_APPLIANCE_MAP = {
  'power-fan': 'fan-001',
  'power-washer': 'washer-001'
};

export const APPLIANCE_SENSOR_MAP = {
  'fan-001': 'power-fan',
  'washer-001': 'power-washer'
};

export const MEASURED_APPLIANCE_IDS = new Set(['fan-001', 'washer-001']);

const NODE_META = {
  'esp32-node-01': {
    nodeId: 'esp32-node-01',
    nodeName: 'Node 1 (Bedroom Suite)',
    sensorId: 'power-fan',
    applianceId: 'fan-001'
  },
  'esp32-node-02': {
    nodeId: 'esp32-node-02',
    nodeName: 'Node 2 (Hall & Kitchen)',
    sensorId: 'power-washer',
    applianceId: 'washer-001'
  }
};

const normalizeApplianceId = (id) => {
  if (!id) return 'fan-001';
  if (id === 'power-fan' || id === 'fan' || id === 'esp32-node-01' || id === 'power-node1') return 'fan-001';
  if (id === 'power-washer' || id === 'washer' || id === 'esp32-node-02' || id === 'power-node2') return 'washer-001';
  return id;
};

const normalizeNodeId = (id) => {
  if (!id) return 'esp32-node-01';
  if (id === '1' || id === 1 || id === 'node1' || id === 'power-node1' || id === 'power-fan' || id === 'fan-001') return 'esp32-node-01';
  if (id === '2' || id === 2 || id === 'node2' || id === 'power-node2' || id === 'power-washer' || id === 'washer-001') return 'esp32-node-02';
  return id;
};

// Cache of latest readings per measured appliance: Map<applianceId, reading>
const appliancePowerCache = new Map();

// Reading history per appliance for trapezoidal integration: Map<applianceId, Array<reading>>
const appliancePowerReadings = new Map();

// Legacy node rail aliases for backward compatibility
const nodePowerCache = appliancePowerCache;
const nodePowerReadings = appliancePowerReadings;

let saveTimer = null;
let isDirty = false;

const pruneOldTransitions = () => {
  const cutoff = Date.now() - RETENTION_MS;
  powerTransitions = powerTransitions.filter((t) => {
    const time = new Date(t.timestamp).getTime();
    return !isNaN(time) && time >= cutoff;
  });
};

const rebuildLastRecordedPower = () => {
  lastRecordedPower.clear();
  const sorted = [...powerTransitions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  for (const t of sorted) {
    lastRecordedPower.set(t.applianceId, Boolean(t.power));
  }
};

const loadTransitions = () => {
  try {
    const file = getTransitionsFile();
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        powerTransitions = parsed;
        pruneOldTransitions();
        rebuildLastRecordedPower();
      }
    }
  } catch {
    // Non-fatal fallback to in-memory
  }
};

const scheduleSave = () => {
  isDirty = true;
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushTransitions();
    }, 10000); // Debounce 10s
    if (saveTimer.unref) saveTimer.unref();
  }
};

export const flushTransitions = () => {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!isDirty) return;
  isDirty = false;

  try {
    const file = getTransitionsFile();
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    pruneOldTransitions();
    fs.writeFileSync(file, JSON.stringify(powerTransitions, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
};

// Ensure pending writes are flushed on shutdown
process.on('beforeExit', flushTransitions);

loadTransitions();

/**
 * Record a power-state transition when reportedState.power changes.
 * Only records when power differs from the last recorded power for that appliance,
 * plus one initial entry at startup for appliances already on.
 */
export const recordPowerTransition = ({ applianceId, power, energyRating, timestamp }) => {
  if (!applianceId) return null;

  const boolPower = Boolean(power);

  if (lastRecordedPower.has(applianceId)) {
    if (lastRecordedPower.get(applianceId) === boolPower) {
      return null; // Identical power update - no entry added
    }
  } else {
    // First time seeing this appliance
    if (!boolPower) {
      lastRecordedPower.set(applianceId, false);
      return null;
    }
    // If it's on initially, record the initial on entry
  }

  const entry = {
    applianceId,
    power: boolPower,
    watts: Number(energyRating) || 40,
    timestamp: new Date(timestamp || Date.now()).toISOString()
  };

  powerTransitions.push(entry);
  lastRecordedPower.set(applianceId, boolPower);
  scheduleSave();
  return entry;
};

/**
 * Integrate energy consumption (kWh) over a window [windowStart, windowEnd]
 * based on recorded on/off state transitions and rated wattage.
 */
export const integrateEnergyKwh = (transitions, ratedWatts, windowStart, windowEnd) => {
  const wStart = new Date(windowStart).getTime();
  const wEnd = new Date(windowEnd).getTime();
  if (wEnd <= wStart) return 0;

  // Filter and sort transitions for this appliance
  const sorted = [...transitions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  if (sorted.length === 0) return 0;

  // Determine state at windowStart
  let isPowered = false;
  for (const t of sorted) {
    if (new Date(t.timestamp).getTime() <= wStart) {
      isPowered = t.power;
    } else {
      break;
    }
  }

  let totalKwh = 0;
  let lastTime = wStart;

  for (const t of sorted) {
    const tTime = new Date(t.timestamp).getTime();
    if (tTime <= wStart) continue;
    if (tTime >= wEnd) break;

    if (isPowered) {
      const hours = (tTime - lastTime) / 3600000;
      totalKwh += (ratedWatts * hours) / 1000;
    }

    isPowered = t.power;
    lastTime = tTime;
  }

  // Account for open interval up to windowEnd
  if (isPowered && lastTime < wEnd) {
    const hours = (wEnd - lastTime) / 3600000;
    totalKwh += (ratedWatts * hours) / 1000;
  }

  return totalKwh;
};

/**
 * Compute energy metrics from rated wattage and real power-state history.
 * If no history exists, returns null for energy values.
 */
export const getEnergyMetrics = (appliances = []) => {
  let totalLiveWatts = 0;
  const deviceBreakdown = [];

  appliances.forEach((app) => {
    const isRunning =
      Boolean(app.reportedState?.power) &&
      (app.type !== 'washing_machine' || app.reportedState?.status === 'running');

    if (MEASURED_APPLIANCE_IDS.has(app.id)) {
      const meas = getAppliancePower(app.id);
      deviceBreakdown.push({
        id: app.id,
        name: app.name,
        type: app.type,
        room: app.room,
        powerWatts: meas.isStale ? null : meas.powerWatts,
        voltage: meas.isStale ? null : meas.voltage,
        current_mA: meas.isStale ? null : meas.current_mA,
        power_mW: meas.isStale ? null : meas.power_mW,
        status: meas.isStale ? 'no_sensor_data' : (isRunning ? 'active' : 'idle'),
        dailyKwh: meas.isStale ? null : meas.todayKwh,
        nominalDailyKwh: null,
        dailyKwhNominal: false,
        isNominal: false,
        isStale: meas.isStale,
        energySource: 'measured_dc_appliance'
      });
    } else {
      // Dropped 2W standby from live watts so live watts strictly matches active load
      const livePower = isRunning ? (Number(app.energyRating) || 50) : 0;
      totalLiveWatts += livePower;

      const nominalKwh = isRunning ? +((livePower * 8) / 1000).toFixed(2) : 0;

      deviceBreakdown.push({
        id: app.id,
        name: app.name,
        type: app.type,
        room: app.room,
        powerWatts: livePower,
        status: isRunning ? 'active' : 'idle',
        dailyKwh: nominalKwh,
        nominalDailyKwh: nominalKwh,
        dailyKwhNominal: true,
        isNominal: true,
        isStale: false,
        energySource: 'estimated_from_rated_power'
      });
    }
  });

  const currency = process.env.ELECTRICITY_CURRENCY || 'INR';
  const defaultTariff = currency === 'INR' ? 8.0 : 0.15;
  const tariff = Number(process.env.ELECTRICITY_TARIFF || defaultTariff);

  // If there are no power transitions recorded, return null for values with no history
  if (powerTransitions.length === 0) {
    return {
      energySource: 'estimated_from_rated_power',
      currency,
      tariff,
      totalLiveWatts,
      todayKwh: null,
      monthKwh: null,
      estimatedBill: null,
      activeApplianceCount: appliances.filter((a) => a.reportedState?.power).length,
      deviceBreakdown,
      measuredAppliances: getMeasuredAppliancesOverview(),
      rails: getNodeRailsOverview(),
      timeline: []
    };
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  let todayKwhTotal = 0;
  let monthKwhTotal = 0;

  appliances.forEach((app) => {
    // Only integrate transitions for estimated appliances; measured appliances integrate from INA219
    if (MEASURED_APPLIANCE_IDS.has(app.id)) return;
    const ratedWatts = Number(app.energyRating) || 40;
    const appTransitions = powerTransitions.filter((t) => t.applianceId === app.id);
    if (appTransitions.length > 0) {
      todayKwhTotal += integrateEnergyKwh(appTransitions, ratedWatts, startOfToday, now);
      monthKwhTotal += integrateEnergyKwh(appTransitions, ratedWatts, startOfMonth, now);
    }
  });

  const todayKwh = +todayKwhTotal.toFixed(2);
  const monthKwh = +monthKwhTotal.toFixed(2);
  const estimatedBill = +(monthKwh * tariff).toFixed(2);

  return {
    energySource: 'estimated_from_rated_power',
    currency,
    tariff,
    totalLiveWatts,
    todayKwh,
    monthKwh,
    estimatedBill,
    activeApplianceCount: appliances.filter((a) => a.reportedState?.power).length,
    deviceBreakdown,
    measuredAppliances: getMeasuredAppliancesOverview(),
    rails: getNodeRailsOverview(),
    timeline: []
  };
};

/**
 * Validate power reading from INA219 sensor.
 * Accepts: voltage in [0, 26] V, current in [-3.5, 3.5] A (or current_mA in [-3500, 3500] mA).
 * Rejects NaN, null, undefined, out-of-range, and non-numeric values.
 */
export const validatePowerReading = (payload) => {
  if (!payload || typeof payload !== 'object') return null;

  const rawV = payload.voltage !== undefined ? Number(payload.voltage) : NaN;
  if (Number.isNaN(rawV) || !Number.isFinite(rawV) || rawV < 0 || rawV > 26) {
    return null;
  }

  let rawCurrent_mA = payload.current_mA !== undefined ? Number(payload.current_mA) : undefined;
  if (rawCurrent_mA === undefined && payload.current !== undefined) {
    const rawCurA = Number(payload.current);
    if (!Number.isNaN(rawCurA) && Number.isFinite(rawCurA)) {
      rawCurrent_mA = rawCurA * 1000;
    }
  }

  if (
    rawCurrent_mA === undefined ||
    Number.isNaN(rawCurrent_mA) ||
    !Number.isFinite(rawCurrent_mA) ||
    rawCurrent_mA < -3500 ||
    rawCurrent_mA > 3500
  ) {
    return null;
  }

  let rawPower_mW = payload.power_mW !== undefined ? Number(payload.power_mW) : undefined;
  if (rawPower_mW === undefined || Number.isNaN(rawPower_mW) || !Number.isFinite(rawPower_mW)) {
    rawPower_mW = Math.abs(rawV * rawCurrent_mA);
  }

  let ts = payload.timestamp || payload.ts;
  let timestampIso = new Date().toISOString();
  if (typeof ts === 'string') {
    const d = new Date(ts);
    if (!isNaN(d.getTime())) {
      timestampIso = d.toISOString();
    }
  } else if (typeof ts === 'number') {
    if (ts > 1_000_000_000_000) {
      timestampIso = new Date(ts).toISOString();
    }
  }

  return {
    voltage: +rawV.toFixed(3),
    current_mA: +rawCurrent_mA.toFixed(2),
    power_mW: +rawPower_mW.toFixed(2),
    timestamp: timestampIso
  };
};

/**
 * Record a validated INA219 power reading for a specific appliance motor driver supply.
 */
export const recordMeasuredPowerReading = ({
  applianceId,
  sensorId,
  nodeId,
  voltage,
  current_mA,
  power_mW,
  timestamp
}) => {
  const targetApplianceId = applianceId || SENSOR_APPLIANCE_MAP[sensorId] || normalizeApplianceId(sensorId || nodeId);
  const nowIso = timestamp || new Date().toISOString();
  const time = new Date(nowIso).getTime();

  const cacheEntry = {
    applianceId: targetApplianceId,
    sensorId: sensorId || APPLIANCE_SENSOR_MAP[targetApplianceId] || `power-${targetApplianceId}`,
    nodeId: nodeId || (targetApplianceId === 'fan-001' ? 'esp32-node-01' : 'esp32-node-02'),
    energySource: 'measured_dc_appliance',
    voltage: Number(voltage),
    current_mA: Number(current_mA),
    power_mW: Number(power_mW),
    powerWatts: +(Number(power_mW) / 1000).toFixed(3),
    lastUpdated: nowIso,
    timestamp: nowIso,
    time
  };

  appliancePowerCache.set(targetApplianceId, cacheEntry);

  if (!appliancePowerReadings.has(targetApplianceId)) {
    appliancePowerReadings.set(targetApplianceId, []);
  }
  const history = appliancePowerReadings.get(targetApplianceId);
  history.push({
    power_mW: Number(power_mW),
    timestamp: nowIso,
    time
  });

  if (history.length > 20000) {
    history.splice(0, history.length - 20000);
  }

  return cacheEntry;
};

/**
 * Integrate measured DC appliance energy (kWh) over a window [windowStart, windowEnd].
 * Never invents data: returns null if no readings exist.
 */
export const integrateApplianceEnergyKwh = (applianceIdOrReadings, windowStart, windowEnd) => {
  let readings = [];
  if (Array.isArray(applianceIdOrReadings)) {
    readings = applianceIdOrReadings;
  } else {
    const targetId = normalizeApplianceId(applianceIdOrReadings);
    readings = appliancePowerReadings.get(targetId) || [];
  }

  if (readings.length === 0) return null;

  const wStart = new Date(windowStart).getTime();
  const wEnd = new Date(windowEnd).getTime();
  if (wEnd <= wStart) return 0;

  const inWindow = readings
    .map((r) => ({
      power_mW: r.power_mW,
      time: r.time || new Date(r.timestamp).getTime()
    }))
    .filter((r) => !isNaN(r.time) && r.time >= wStart && r.time <= wEnd)
    .sort((a, b) => a.time - b.time);

  if (inWindow.length === 0) return null;
  if (inWindow.length === 1) return 0;

  let totalKwh = 0;
  // Maximum step gap: 10,000ms. If readings are interrupted, do not invent assumed consumption.
  const MAX_STEP_GAP_MS = 10000;

  for (let i = 1; i < inWindow.length; i++) {
    const prev = inWindow[i - 1];
    const curr = inWindow[i];
    const dt = curr.time - prev.time;
    if (dt > 0 && dt <= MAX_STEP_GAP_MS) {
      const avgWatts = (prev.power_mW + curr.power_mW) / 2000;
      const hours = dt / 3600000;
      totalKwh += (avgWatts * hours) / 1000;
    }
  }

  return +totalKwh.toFixed(4);
};

export const integrateNodeEnergyKwh = integrateApplianceEnergyKwh;

/**
 * Get measured power telemetry and integrated energy for a specific appliance motor driver.
 * If sensor has failed or is missing, returns null for values and marks isStale: true.
 */
export const getAppliancePower = (applianceId, { maxAgeMs = 5000, nowTime = Date.now() } = {}) => {
  const normId = normalizeApplianceId(applianceId);
  const sensorId = APPLIANCE_SENSOR_MAP[normId] || `power-${normId}`;
  const meta = Object.values(NODE_META).find((m) => m.applianceId === normId) || {
    nodeId: normId === 'fan-001' ? 'esp32-node-01' : 'esp32-node-02',
    nodeName: normId === 'fan-001' ? 'Node 1 (Bedroom Suite)' : 'Node 2 (Hall & Kitchen)',
    sensorId,
    applianceId: normId
  };

  const cached = appliancePowerCache.get(normId);
  const now = typeof nowTime === 'number' ? nowTime : new Date(nowTime).getTime();
  const nowDate = new Date(now);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 0, 0, 0, 0);

  if (!cached) {
    return {
      applianceId: normId,
      nodeId: meta.nodeId,
      nodeName: meta.nodeName,
      sensorId: meta.sensorId,
      energySource: 'measured_dc_appliance',
      voltage: null,
      current_mA: null,
      power_mW: null,
      powerWatts: null,
      todayKwh: null,
      isStale: true,
      lastUpdated: null,
      status: 'no_sensor_data'
    };
  }

  const updatedTime = new Date(cached.lastUpdated).getTime();
  const age = now - updatedTime;
  const isStale = isNaN(updatedTime) || age > maxAgeMs;

  const todayKwh = integrateApplianceEnergyKwh(normId, startOfToday, nowDate);

  return {
    applianceId: normId,
    nodeId: cached.nodeId || meta.nodeId,
    nodeName: meta.nodeName,
    sensorId: cached.sensorId || meta.sensorId,
    energySource: 'measured_dc_appliance',
    voltage: isStale ? null : cached.voltage,
    current_mA: isStale ? null : cached.current_mA,
    power_mW: isStale ? null : cached.power_mW,
    powerWatts: isStale ? null : +(cached.power_mW / 1000).toFixed(2),
    todayKwh: isStale ? null : todayKwh,
    isStale,
    lastUpdated: cached.lastUpdated,
    status: isStale ? 'stale' : 'active'
  };
};

export const getMeasuredAppliancesOverview = (options = { maxAgeMs: 5000 }) => {
  return {
    'fan-001': getAppliancePower('fan-001', options),
    'washer-001': getAppliancePower('washer-001', options)
  };
};

/**
 * Backward compatibility alias for getNodeRail
 */
export const getNodeRail = (nodeId, { maxAgeMs = 5000, nowTime = Date.now() } = {}) => {
  const normId = normalizeNodeId(nodeId);
  const targetAppId = normId === 'esp32-node-01' ? 'fan-001' : (normId === 'esp32-node-02' ? 'washer-001' : normId);
  const meas = getAppliancePower(targetAppId, { maxAgeMs, nowTime });
  return {
    ...meas,
    nodeId: normId,
    nodeName: normId === 'esp32-node-01' ? 'Node 1 (Bedroom Suite)' : 'Node 2 (Hall & Kitchen)',
    energySource: 'measured_dc_rail'
  };
};

export const getNodeRailsOverview = (options = { maxAgeMs: 5000 }) => {
  return {
    'esp32-node-01': getNodeRail('esp32-node-01', options),
    'esp32-node-02': getNodeRail('esp32-node-02', options)
  };
};

export const _resetForTesting = () => {
  powerTransitions = [];
  lastRecordedPower.clear();
  appliancePowerCache.clear();
  appliancePowerReadings.clear();
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  isDirty = false;

  const customDir = process.env.ENERGY_DATA_DIR || process.env.DATA_DIR;
  if (customDir) {
    const file = path.resolve(customDir, 'energy_transitions.json');
    try {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    } catch {
      // Non-fatal
    }
  }
};

export const _reloadForTesting = () => {
  flushTransitions();
  powerTransitions = [];
  lastRecordedPower.clear();
  loadTransitions();
};
