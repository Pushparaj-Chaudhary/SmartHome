/**
 * Tracks real ESP32 hardware presence via MQTT availability (LWT)
 * and HTTP /api/status health checks with an expiration timeout.
 * Supports per-device tracking while maintaining backward-compatible global fallbacks.
 * The backend broker connection alone NEVER marks an ESP32 as online.
 */

const PRESENCE_TIMEOUT_MS = 60000; // 60 seconds (prevents premature timeout between heartbeats)

let globalMqttSeen = 0;
let globalHttpSeen = 0;
let globalMqttAvailabilityState = 'offline';

const devicePresenceMap = new Map();

export const recordEspMqttAvailability = (status, deviceId = null) => {
  const norm = String(status || '').trim().toLowerCase();
  const state = norm === 'online' ? 'online' : 'offline';
  const now = Date.now();

  if (deviceId) {
    let entry = devicePresenceMap.get(deviceId);
    if (!entry) {
      entry = { lastMqttSeen: 0, lastHttpSeen: 0, mqttAvailabilityState: 'offline' };
      devicePresenceMap.set(deviceId, entry);
    }
    entry.mqttAvailabilityState = state;
    entry.lastMqttSeen = state === 'online' ? now : 0;
  } else {
    globalMqttAvailabilityState = state;
    globalMqttSeen = state === 'online' ? now : 0;
    for (const entry of devicePresenceMap.values()) {
      entry.mqttAvailabilityState = state;
      entry.lastMqttSeen = state === 'online' ? now : 0;
    }
  }

  // Synchronize global MQTT presence
  if (state === 'online') {
    globalMqttAvailabilityState = 'online';
    globalMqttSeen = Math.max(globalMqttSeen, now);
  } else {
    const anyStillOnline = Array.from(devicePresenceMap.values()).some(
      (e) => e.mqttAvailabilityState === 'online' && (now - e.lastMqttSeen <= PRESENCE_TIMEOUT_MS)
    );
    if (!anyStillOnline) {
      globalMqttAvailabilityState = 'offline';
      globalMqttSeen = 0;
    }
  }
};

export const recordEspMqttActivity = (deviceId = null) => {
  const now = Date.now();
  globalMqttAvailabilityState = 'online';
  globalMqttSeen = now;

  if (deviceId) {
    let entry = devicePresenceMap.get(deviceId);
    if (!entry) {
      entry = { lastMqttSeen: 0, lastHttpSeen: 0, mqttAvailabilityState: 'offline' };
      devicePresenceMap.set(deviceId, entry);
    }
    entry.mqttAvailabilityState = 'online';
    entry.lastMqttSeen = now;
  } else {
    for (const entry of devicePresenceMap.values()) {
      entry.mqttAvailabilityState = 'online';
      entry.lastMqttSeen = now;
    }
  }
};

export const recordEspHttpActivity = (deviceId = null) => {
  const now = Date.now();
  globalHttpSeen = now;

  if (deviceId) {
    let entry = devicePresenceMap.get(deviceId);
    if (!entry) {
      entry = { lastMqttSeen: 0, lastHttpSeen: 0, mqttAvailabilityState: 'offline' };
      devicePresenceMap.set(deviceId, entry);
    }
    entry.lastHttpSeen = now;
  } else {
    for (const entry of devicePresenceMap.values()) {
      entry.lastHttpSeen = now;
    }
  }
};

export const recordEspOffline = (channel = 'all', deviceId = null) => {
  const now = Date.now();
  if (deviceId) {
    const entry = devicePresenceMap.get(deviceId);
    if (entry) {
      if (channel === 'all' || channel === 'mqtt') {
        entry.mqttAvailabilityState = 'offline';
        entry.lastMqttSeen = 0;
      }
      if (channel === 'all' || channel === 'http') {
        entry.lastHttpSeen = 0;
      }
    }
    if (channel === 'all' || channel === 'mqtt') {
      const anyMqtt = Array.from(devicePresenceMap.values()).some(
        (e) => e.mqttAvailabilityState === 'online' && (now - e.lastMqttSeen <= PRESENCE_TIMEOUT_MS)
      );
      if (!anyMqtt) {
        globalMqttAvailabilityState = 'offline';
        globalMqttSeen = 0;
      }
    }
    if (channel === 'all' || channel === 'http') {
      const anyHttp = Array.from(devicePresenceMap.values()).some(
        (e) => now - e.lastHttpSeen <= PRESENCE_TIMEOUT_MS
      );
      if (!anyHttp) {
        globalHttpSeen = 0;
      }
    }
  } else {
    if (channel === 'all' || channel === 'mqtt') {
      globalMqttAvailabilityState = 'offline';
      globalMqttSeen = 0;
    }
    if (channel === 'all' || channel === 'http') {
      globalHttpSeen = 0;
    }
    for (const entry of devicePresenceMap.values()) {
      if (channel === 'all' || channel === 'mqtt') {
        entry.mqttAvailabilityState = 'offline';
        entry.lastMqttSeen = 0;
      }
      if (channel === 'all' || channel === 'http') {
        entry.lastHttpSeen = 0;
      }
    }
  }
};

export const isEspOnline = (deviceId = null) => {
  const now = Date.now();
  if (deviceId) {
    if (devicePresenceMap.has(deviceId)) {
      const entry = devicePresenceMap.get(deviceId);
      const mqttFresh = (entry.mqttAvailabilityState === 'online') && (now - entry.lastMqttSeen <= PRESENCE_TIMEOUT_MS);
      const httpFresh = (now - entry.lastHttpSeen <= PRESENCE_TIMEOUT_MS);
      return mqttFresh || httpFresh;
    }
    // If per-device tracking is active, an unseen device is offline
    if (devicePresenceMap.size > 0) {
      return false;
    }
    // Backward-compatible fallback to global check when no per-device entries exist
    const mqttFresh = (globalMqttAvailabilityState === 'online') && (now - globalMqttSeen <= PRESENCE_TIMEOUT_MS);
    const httpFresh = (now - globalHttpSeen <= PRESENCE_TIMEOUT_MS);
    return mqttFresh || httpFresh;
  }

  // Global check: fresh if direct global is fresh OR any device in devicePresenceMap is fresh
  const globalMqttFresh = (globalMqttAvailabilityState === 'online') && (now - globalMqttSeen <= PRESENCE_TIMEOUT_MS);
  const globalHttpFresh = (now - globalHttpSeen <= PRESENCE_TIMEOUT_MS);
  if (globalMqttFresh || globalHttpFresh) return true;

  for (const entry of devicePresenceMap.values()) {
    const mqttFresh = (entry.mqttAvailabilityState === 'online') && (now - entry.lastMqttSeen <= PRESENCE_TIMEOUT_MS);
    const httpFresh = (now - entry.lastHttpSeen <= PRESENCE_TIMEOUT_MS);
    if (mqttFresh || httpFresh) return true;
  }
  return false;
};

export const getEspPresence = (deviceId = null) => {
  const now = Date.now();
  if (deviceId) {
    if (devicePresenceMap.has(deviceId)) {
      const entry = devicePresenceMap.get(deviceId);
      const mqttFresh = (entry.mqttAvailabilityState === 'online') && (now - entry.lastMqttSeen <= PRESENCE_TIMEOUT_MS);
      const httpFresh = (now - entry.lastHttpSeen <= PRESENCE_TIMEOUT_MS);
      const online = mqttFresh || httpFresh;

      let via = 'none';
      if (mqttFresh && httpFresh) via = 'both';
      else if (mqttFresh) via = 'mqtt';
      else if (httpFresh) via = 'http';

      const mostRecent = Math.max(entry.lastMqttSeen, entry.lastHttpSeen);
      const ageSeconds = mostRecent > 0 ? Math.floor((now - mostRecent) / 1000) : 999999;

      return {
        isOnline: online,
        via,
        mqttFresh,
        httpFresh,
        lastSeen: mostRecent > 0 ? new Date(mostRecent).toISOString() : null,
        ageSeconds
      };
    }

    // If per-device tracking is active, an unseen device is offline
    if (devicePresenceMap.size > 0) {
      return {
        isOnline: false,
        via: 'none',
        mqttFresh: false,
        httpFresh: false,
        lastSeen: null,
        ageSeconds: 999999
      };
    }

    // Backward-compatible fallback to global presence
    const mqttFresh = (globalMqttAvailabilityState === 'online') && (now - globalMqttSeen <= PRESENCE_TIMEOUT_MS);
    const httpFresh = (now - globalHttpSeen <= PRESENCE_TIMEOUT_MS);
    const online = mqttFresh || httpFresh;

    let via = 'none';
    if (mqttFresh && httpFresh) via = 'both';
    else if (mqttFresh) via = 'mqtt';
    else if (httpFresh) via = 'http';

    const mostRecent = Math.max(globalMqttSeen, globalHttpSeen);
    const ageSeconds = mostRecent > 0 ? Math.floor((now - mostRecent) / 1000) : 999999;

    return {
      isOnline: online,
      via,
      mqttFresh,
      httpFresh,
      lastSeen: mostRecent > 0 ? new Date(mostRecent).toISOString() : null,
      ageSeconds
    };
  }

  // Global check: aggregate across global variables AND all devices in devicePresenceMap
  let anyMqttFresh = (globalMqttAvailabilityState === 'online') && (now - globalMqttSeen <= PRESENCE_TIMEOUT_MS);
  let anyHttpFresh = (now - globalHttpSeen <= PRESENCE_TIMEOUT_MS);
  let mostRecentFresh = Math.max(
    (globalMqttAvailabilityState === 'online' && now - globalMqttSeen <= PRESENCE_TIMEOUT_MS ? globalMqttSeen : 0),
    (now - globalHttpSeen <= PRESENCE_TIMEOUT_MS ? globalHttpSeen : 0)
  );
  let mostRecentOverall = Math.max(globalMqttSeen, globalHttpSeen);

  for (const entry of devicePresenceMap.values()) {
    const devMqttFresh = (entry.mqttAvailabilityState === 'online') && (now - entry.lastMqttSeen <= PRESENCE_TIMEOUT_MS);
    const devHttpFresh = (now - entry.lastHttpSeen <= PRESENCE_TIMEOUT_MS);
    if (devMqttFresh) anyMqttFresh = true;
    if (devHttpFresh) anyHttpFresh = true;
    if (devMqttFresh && entry.lastMqttSeen > mostRecentFresh) mostRecentFresh = entry.lastMqttSeen;
    if (devHttpFresh && entry.lastHttpSeen > mostRecentFresh) mostRecentFresh = entry.lastHttpSeen;
    const devOverall = Math.max(entry.lastMqttSeen || 0, entry.lastHttpSeen || 0);
    if (devOverall > mostRecentOverall) mostRecentOverall = devOverall;
  }

  const online = anyMqttFresh || anyHttpFresh;
  let via = 'none';
  if (anyMqttFresh && anyHttpFresh) via = 'both';
  else if (anyMqttFresh) via = 'mqtt';
  else if (anyHttpFresh) via = 'http';

  const mostRecent = online ? mostRecentFresh : mostRecentOverall;
  const ageSeconds = mostRecent > 0 ? Math.floor((now - mostRecent) / 1000) : 999999;

  return {
    isOnline: online,
    via,
    mqttFresh: anyMqttFresh,
    httpFresh: anyHttpFresh,
    lastSeen: mostRecent > 0 ? new Date(mostRecent).toISOString() : null,
    ageSeconds
  };
};

export const resetEspPresence = () => {
  globalMqttSeen = 0;
  globalHttpSeen = 0;
  globalMqttAvailabilityState = 'offline';
  devicePresenceMap.clear();
};
