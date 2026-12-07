/**
 * In-memory telemetry cache for ambient climate sensor readings (DHT22).
 * Prevents phantom/invented temperature data and provides freshness tracking.
 */

let latestClimate = null;

export const recordClimateTelemetry = (reading) => {
  if (!reading || (reading.temperature === undefined && reading.humidity === undefined)) {
    return null;
  }

  const validTemp = reading.temperature !== undefined && !Number.isNaN(Number(reading.temperature))
    ? Number(reading.temperature)
    : (latestClimate ? latestClimate.temperature : null);

  const validHum = reading.humidity !== undefined && !Number.isNaN(Number(reading.humidity))
    ? Number(reading.humidity)
    : (latestClimate ? latestClimate.humidity : null);

  latestClimate = {
    temperature: validTemp,
    humidity: validHum,
    unit: reading.unit || '°C',
    zone: reading.zone || 'Bedroom',
    source: reading.source || 'DHT22',
    deviceId: reading.deviceId || 'esp32-node-01',
    timestamp: new Date().toISOString()
  };

  return latestClimate;
};

export const getLatestClimate = ({ maxAgeMs = 120000 } = {}) => {
  if (!latestClimate) {
    return null;
  }

  const ageMs = Date.now() - new Date(latestClimate.timestamp).getTime();
  const isStale = ageMs >= maxAgeMs;

  return {
    ...latestClimate,
    ageSeconds: Math.floor(ageMs / 1000),
    isStale
  };
};

export const clearTelemetryCache = () => {
  latestClimate = null;
};
