import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';
import {
  validatePowerReading,
  recordMeasuredPowerReading,
  integrateApplianceEnergyKwh,
  integrateNodeEnergyKwh,
  getAppliancePower,
  getMeasuredAppliancesOverview,
  getNodeRail,
  getNodeRailsOverview,
  getEnergyMetrics,
  SENSOR_APPLIANCE_MAP,
  APPLIANCE_SENSOR_MAP,
  MEASURED_APPLIANCE_IDS,
  _resetForTesting
} from '../src/services/energyService.js';

test('INA219 Power Sensor - Validation: accepts valid ranges and rejects invalid data', () => {
  _resetForTesting();

  // Valid 12V 500mA reading
  const validReading = validatePowerReading({
    voltage: 12.05,
    current_mA: 500.25,
    power_mW: 6028.01,
    ts: 123456
  });
  assert.ok(validReading, 'Valid reading should be accepted');
  assert.equal(validReading.voltage, 12.05);
  assert.equal(validReading.current_mA, 500.25);
  assert.equal(validReading.power_mW, 6028.01);

  // Valid with current specified in Amperes
  const validAmpReading = validatePowerReading({
    voltage: 5.0,
    current: 1.5
  });
  assert.ok(validAmpReading);
  assert.equal(validAmpReading.voltage, 5.0);
  assert.equal(validAmpReading.current_mA, 1500);

  // Boundary voltage checks: 0V and 26V are accepted
  assert.ok(validatePowerReading({ voltage: 0, current_mA: 0 }));
  assert.ok(validatePowerReading({ voltage: 26.0, current_mA: 3500 }));

  // Voltage out of bounds
  assert.equal(validatePowerReading({ voltage: -0.1, current_mA: 100 }), null, 'Negative voltage rejected');
  assert.equal(validatePowerReading({ voltage: 26.01, current_mA: 100 }), null, 'Voltage > 26V rejected');
  assert.equal(validatePowerReading({ voltage: 'invalid', current_mA: 100 }), null, 'Non-numeric voltage rejected');
  assert.equal(validatePowerReading({ voltage: NaN, current_mA: 100 }), null, 'NaN voltage rejected');
  assert.equal(validatePowerReading({ current_mA: 100 }), null, 'Missing voltage rejected');

  // Current boundary and out of bounds: range is -3.5A to +3.5A (-3500mA to +3500mA)
  assert.ok(validatePowerReading({ voltage: 12, current_mA: -3500 }));
  assert.ok(validatePowerReading({ voltage: 12, current_mA: 3500 }));
  assert.equal(validatePowerReading({ voltage: 12, current_mA: -3501 }), null, 'Current < -3.5A rejected');
  assert.equal(validatePowerReading({ voltage: 12, current_mA: 3501 }), null, 'Current > 3.5A rejected');
  assert.equal(validatePowerReading({ voltage: 12, current: -3.51 }), null, 'Current < -3.5A in amps rejected');
  assert.equal(validatePowerReading({ voltage: 12, current: 3.51 }), null, 'Current > 3.5A in amps rejected');
  assert.equal(validatePowerReading({ voltage: 12, current_mA: NaN }), null, 'NaN current rejected');
  assert.equal(validatePowerReading({ voltage: 12 }), null, 'Missing current rejected');

  // Null/non-object payload
  assert.equal(validatePowerReading(null), null);
  assert.equal(validatePowerReading(undefined), null);
  assert.equal(validatePowerReading('12V'), null);
});

test('INA219 Power Sensor - Stale Labelling: fresh readings active, old readings marked stale', () => {
  _resetForTesting();

  const baseTime = Date.now();
  recordMeasuredPowerReading({
    nodeId: 'esp32-node-01',
    sensorId: 'power-fan',
    applianceId: 'fan-001',
    voltage: 12.0,
    current_mA: 400,
    power_mW: 4800,
    timestamp: new Date(baseTime).toISOString()
  });

  // Fresh reading within maxAge (e.g. 5000ms)
  const freshFan = getAppliancePower('fan-001', { maxAgeMs: 5000, nowTime: baseTime + 1000 });
  assert.equal(freshFan.isStale, false, 'Reading within maxAge should not be stale');
  assert.equal(freshFan.status, 'active');
  assert.equal(freshFan.voltage, 12.0);
  assert.equal(freshFan.current_mA, 400);
  assert.equal(freshFan.powerWatts, 4.8);
  assert.equal(freshFan.energySource, 'measured_dc_appliance');

  // Reading older than maxAgeMs (simulating 6 seconds later)
  const staleFan = getAppliancePower('fan-001', { maxAgeMs: 5000, nowTime: baseTime + 6000 });
  assert.equal(staleFan.isStale, true, 'Reading older than maxAgeMs must be marked isStale: true');
  assert.equal(staleFan.status, 'stale');
  assert.equal(staleFan.voltage, null, 'Stale sensor must report null voltage');
  assert.equal(staleFan.current_mA, null, 'Stale sensor must report null current');
  assert.equal(staleFan.powerWatts, null, 'Stale sensor must report null power');
});

test('INA219 Power Sensor - Per-Appliance Integration: integrates measured kWh independently per motor driver', () => {
  _resetForTesting();

  const t0 = new Date('2026-11-21T00:00:00.000Z').getTime();
  const t1Hour = t0 + 3600 * 1000;

  // Simulate Ceiling Fan (fan-001): Constant 12V @ 1A = 12,000 mW (12 W) over 1 hour
  // Delivered as readings spaced by 5 seconds (within MAX_STEP_GAP_MS)
  const readingsFan = [];
  for (let t = t0; t <= t1Hour; t += 5000) {
    readingsFan.push({
      power_mW: 12000,
      timestamp: new Date(t).toISOString(),
      time: t
    });
  }

  // 12 Watts for 1 hour = 0.012 kWh
  const kwhFan = integrateApplianceEnergyKwh(readingsFan, t0, t1Hour);
  assert.ok(Math.abs(kwhFan - 0.012) < 0.0005, `Fan should integrate to ~0.012 kWh, got ${kwhFan}`);

  // Simulate Washer (washer-001): Constant 12V @ 2A = 24,000 mW (24 W) over 1 hour
  const readingsWasher = [];
  for (let t = t0; t <= t1Hour; t += 5000) {
    readingsWasher.push({
      power_mW: 24000,
      timestamp: new Date(t).toISOString(),
      time: t
    });
  }

  // 24 Watts for 1 hour = 0.024 kWh
  const kwhWasher = integrateApplianceEnergyKwh(readingsWasher, t0, t1Hour);
  assert.ok(Math.abs(kwhWasher - 0.024) < 0.0005, `Washer should integrate to ~0.024 kWh, got ${kwhWasher}`);

  // Test independent recording into state using sensor IDs and appliance IDs
  for (let t = t0; t <= t0 + 60000; t += 5000) {
    recordMeasuredPowerReading({
      nodeId: 'esp32-node-01',
      sensorId: 'power-fan',
      voltage: 12.0,
      current_mA: 1000,
      power_mW: 12000,
      timestamp: new Date(t).toISOString()
    });
    recordMeasuredPowerReading({
      nodeId: 'esp32-node-02',
      sensorId: 'power-washer',
      voltage: 12.0,
      current_mA: 2000,
      power_mW: 24000,
      timestamp: new Date(t).toISOString()
    });
  }

  const fanPower = getAppliancePower('fan-001', { nowTime: t0 + 60000 });
  const washerPower = getAppliancePower('washer-001', { nowTime: t0 + 60000 });

  assert.equal(fanPower.applianceId, 'fan-001');
  assert.equal(fanPower.sensorId, 'power-fan');
  assert.equal(fanPower.voltage, 12.0);
  assert.equal(fanPower.powerWatts, 12.0);
  assert.equal(fanPower.energySource, 'measured_dc_appliance');

  assert.equal(washerPower.applianceId, 'washer-001');
  assert.equal(washerPower.sensorId, 'power-washer');
  assert.equal(washerPower.voltage, 12.0);
  assert.equal(washerPower.powerWatts, 24.0);
  assert.equal(washerPower.energySource, 'measured_dc_appliance');
});

test('INA219 Power Sensor - Source Selection: fan and washer use measured_dc_appliance while others keep estimated_from_rated_power', () => {
  _resetForTesting();

  const now = Date.now();
  // Record fresh reading for fan-001
  recordMeasuredPowerReading({
    nodeId: 'esp32-node-01',
    sensorId: 'power-fan',
    applianceId: 'fan-001',
    voltage: 12.0,
    current_mA: 800,
    power_mW: 9600,
    timestamp: new Date(now).toISOString()
  });

  const mockAppliances = [
    { id: 'light-001', name: 'Hall Light', energyRating: 60, reportedState: { power: true } },
    { id: 'light-002', name: 'Bedside Lamp', energyRating: 40, reportedState: { power: false } },
    { id: 'fan-001', name: 'Ceiling Fan', energyRating: 75, reportedState: { power: true } },
    { id: 'washer-001', name: 'Washing Machine', energyRating: 500, reportedState: { power: false } }
  ];

  const metrics = getEnergyMetrics(mockAppliances);

  // Breakdown verification
  const lightItem = metrics.deviceBreakdown.find((d) => d.id === 'light-001');
  assert.equal(lightItem.energySource, 'estimated_from_rated_power');
  assert.equal(lightItem.powerWatts, 60);

  const fanItem = metrics.deviceBreakdown.find((d) => d.id === 'fan-001');
  assert.equal(fanItem.energySource, 'measured_dc_appliance');
  assert.equal(fanItem.powerWatts, 9.6); // 9600 mW / 1000 = 9.6 W measured, NOT rated 75W
  assert.equal(fanItem.voltage, 12.0);
  assert.equal(fanItem.current_mA, 800);

  const washerItem = metrics.deviceBreakdown.find((d) => d.id === 'washer-001');
  assert.equal(washerItem.energySource, 'measured_dc_appliance');
  assert.equal(washerItem.powerWatts, null, 'Unmeasured washer must report null power, never invent data');
  assert.equal(washerItem.isStale, true);

  // Never mix sources in one number: totalLiveWatts strictly sums estimated appliances only
  assert.equal(metrics.totalLiveWatts, 60, 'totalLiveWatts must reflect only active estimated appliances (60W)');
});

test('INA219 Power Sensor - Never Invent Data: failed sensor never produces a number', () => {
  _resetForTesting();

  // Initially, before any hardware sensor sends data, or if begin() fails
  const overview = getMeasuredAppliancesOverview();

  // Fan and washer must have null values and isStale: true
  assert.equal(overview['fan-001'].voltage, null, 'Failed/absent sensor must not invent voltage');
  assert.equal(overview['fan-001'].current_mA, null, 'Failed/absent sensor must not invent current');
  assert.equal(overview['fan-001'].powerWatts, null, 'Failed/absent sensor must not invent power');
  assert.equal(overview['fan-001'].todayKwh, null, 'Failed/absent sensor must not invent kWh');
  assert.equal(overview['fan-001'].isStale, true);
  assert.equal(overview['fan-001'].energySource, 'measured_dc_appliance');

  assert.equal(overview['washer-001'].voltage, null);
  assert.equal(overview['washer-001'].current_mA, null);
  assert.equal(overview['washer-001'].powerWatts, null);
  assert.equal(overview['washer-001'].isStale, true);
  assert.equal(overview['washer-001'].energySource, 'measured_dc_appliance');
});
