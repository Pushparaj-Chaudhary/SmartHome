import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';
import {
  recordClimateTelemetry,
  getLatestClimate,
  clearTelemetryCache
} from '../src/services/telemetryCache.js';

test('TelemetryCache - stores and retrieves real DHT22 readings', () => {
  clearTelemetryCache();

  assert.equal(getLatestClimate(), null, 'Initially cache must be null');

  const reading = recordClimateTelemetry({
    temperature: 24.2,
    humidity: 48.5,
    unit: '°C',
    zone: 'Living Room',
    source: 'DHT22'
  });

  assert.ok(reading, 'Reading must be recorded');
  assert.equal(reading.temperature, 24.2);
  assert.equal(reading.humidity, 48.5);

  const cached = getLatestClimate();
  assert.ok(cached, 'Cached reading must exist');
  assert.equal(cached.temperature, 24.2);
  assert.equal(cached.humidity, 48.5);
  assert.equal(cached.isStale, false);
});

test('TelemetryCache - marks telemetry as stale when older than threshold', () => {
  clearTelemetryCache();

  recordClimateTelemetry({
    temperature: 22.0,
    humidity: 50.0
  });

  // Check with small threshold (e.g. 0ms)
  const staleCheck = getLatestClimate({ maxAgeMs: 0 });
  assert.ok(staleCheck);
  assert.equal(staleCheck.isStale, true);

  // Check with standard threshold (120,000ms = 2 min)
  const freshCheck = getLatestClimate({ maxAgeMs: 120000 });
  assert.ok(freshCheck);
  assert.equal(freshCheck.isStale, false);
});

test('TelemetryCache - rejects invalid/empty telemetry', () => {
  clearTelemetryCache();

  const emptyResult = recordClimateTelemetry(null);
  assert.equal(emptyResult, null);
  assert.equal(getLatestClimate(), null);
});

