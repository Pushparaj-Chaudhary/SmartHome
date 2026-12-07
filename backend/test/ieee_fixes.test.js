import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_validation_key_12345';
process.env.MQTT_BACKEND_USER = 'test_mqtt_user';
process.env.MQTT_BACKEND_PASS = 'test_mqtt_pass';
process.env.ESP32_API_KEY = 'test_esp32_key';
process.env.MQTT_DEVICES = 'esp32-node-01,esp32-node-02';
process.env.OFFLINE_MODE = 'true';

import {
  evaluateTemperature,
  getClimateGuardState,
  updateClimateGuardConfig,
  getEffectiveCooldown,
  _resetAutomationStateForTesting
} from '../src/services/automationEngine.js';
import {
  _setMqttClientForTesting,
  mqttEvents
} from '../src/services/mqttService.js';
import {
  sendAndConfirm,
  doesStateMatch,
  _setHttpSenderForTesting
} from '../src/services/controlConfirmation.js';
import {
  resetEspPresence,
  recordEspOffline,
  recordEspMqttActivity,
  recordEspHttpActivity,
  recordEspMqttAvailability,
  isEspOnline,
  getEspPresence
} from '../src/services/devicePresence.js';
import { createVoiceService, resetVoiceSessions } from '../src/services/voice/voiceService.js';
import { runAutomationManual } from '../src/controllers/automationController.js';
import { getEnergyOverview } from '../src/controllers/sensorController.js';
import {
  getEnergyMetrics,
  recordPowerTransition,
  integrateEnergyKwh,
  flushTransitions,
  _resetForTesting as resetEnergyForTesting,
  _reloadForTesting as reloadEnergyForTesting
} from '../src/services/energyService.js';
import {
  REQUIRED_ENV_VARS,
  validateRequiredEnv
} from '../src/utils/envValidator.js';
import {
  ApplianceRepo,
  AutomationRepo,
  SensorRepo
} from '../src/models/repo.js';

const createMockRes = () => {
  let statusCode = 200;
  let jsonBody = null;
  return {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      jsonBody = body;
      return this;
    },
    getStatusCode: () => statusCode,
    getBody: () => jsonBody
  };
};

test('A1 & Criterion 3: Mocked MQTT temperature >= highThreshold produces exactly one AC command, and cooldown suppresses repeats', async () => {
  _resetAutomationStateForTesting();

  // Ensure ac-001 is initialized in off state
  await ApplianceRepo.update('ac-001', {
    desiredState: { power: false, temperature: 24 },
    reportedState: { power: false, temperature: 24, lastUpdated: new Date().toISOString() }
  });

  // Track published MQTT commands
  const publishedCommands = [];
  const mockMqttClient = new EventEmitter();
  mockMqttClient.publish = (topic, message, opts, cb) => {
    publishedCommands.push({ topic, message: JSON.parse(message) });
    if (typeof opts === 'function') opts(null);
    else if (typeof cb === 'function') cb(null);

    // Auto-respond with realistic ESP32 reported state ({power, temperature, irEncodesTemperature})
    setTimeout(() => {
      mqttEvents.emit('state:ac-001', {
        applianceId: 'ac-001',
        state: { power: true, temperature: 22, irEncodesTemperature: false }
      });
    }, 10);
  };

  _setMqttClientForTesting(mockMqttClient, true);
  resetEspPresence();
  recordEspMqttActivity('esp32-node-01');

  updateClimateGuardConfig({
    isEnabled: true,
    highThreshold: 26.0,
    targetCoolTemp: 22,
    cooldownSeconds: 10
  });

  // First high temperature reading (object format)
  await evaluateTemperature({
    temperature: 30.5,
    humidity: 65,
    unit: '°C',
    zone: 'Bedroom',
    source: 'ESP32-MQTT'
  });

  assert.equal(publishedCommands.length, 1, 'Exactly one AC command should be published on high temp');
  assert.equal(publishedCommands[0].message.power, true);
  assert.equal(publishedCommands[0].message.temperature, 22);
  assert.equal(publishedCommands[0].message.targetTemperature, 22);
  assert.equal(publishedCommands[0].message.mode, undefined, 'Only firmware-reported keys should be sent');
  assert.equal(publishedCommands[0].message.fanSpeed, undefined, 'Only firmware-reported keys should be sent');

  // Immediately publish a second high reading - should be suppressed by cooldown
  await evaluateTemperature({
    temperature: 31.0,
    humidity: 68,
    unit: '°C',
    zone: 'Bedroom',
    source: 'ESP32-MQTT'
  });

  assert.equal(publishedCommands.length, 1, 'Cooldown must suppress immediate repeated commands');

  // Also test that evaluateTemperature tolerates a bare number defensively
  await evaluateTemperature(28.0);
  assert.equal(publishedCommands.length, 1, 'Bare number tolerated and still within cooldown');

  _setMqttClientForTesting(null, false);
});

test('Item 3: doesStateMatch confirms realistic ESP32 AC state packet', () => {
  const realisticEspState = {
    power: true,
    temperature: 22,
    irEncodesTemperature: false
  };

  // Target command with temperature and targetTemperature
  const target1 = { power: true, temperature: 22, targetTemperature: 22 };
  assert.equal(doesStateMatch(target1, realisticEspState), true, 'Realistic state should match power and temperature');

  // Target command with mode/fanSpeed should also match since hardware does not report them
  const target2 = { power: true, mode: 'cool', temperature: 22, fanSpeed: 'high' };
  assert.equal(doesStateMatch(target2, realisticEspState), true, 'Non-reported mode/fanSpeed should be safely ignored');

  // Mismatch in power should not confirm
  const targetMismatch = { power: false, temperature: 22 };
  assert.equal(doesStateMatch(targetMismatch, realisticEspState), false, 'Mismatched power should not match');
});

test('Item 3: Climate Guard applies exponential retry back-off on unconfirmed delivery', async () => {
  _resetAutomationStateForTesting();

  updateClimateGuardConfig({
    isEnabled: true,
    highThreshold: 26.0,
    targetCoolTemp: 22,
    cooldownSeconds: 8
  });

  // Put ESP32 offline so sendAndConfirm fails immediately
  resetEspPresence();
  recordEspOffline();

  await ApplianceRepo.update('ac-001', {
    reportedState: { power: false, temperature: 28 }
  });

  assert.equal(getEffectiveCooldown(), 8, 'Initial effective cooldown should be 8s');

  // Trigger high temp with offline ESP32 -> delivery fails
  await evaluateTemperature({ temperature: 31.0, humidity: 60 });

  // Effective cooldown should now back off
  const backedOffCooldown = getEffectiveCooldown();
  assert.ok(backedOffCooldown > 8, `Effective cooldown should increase after failure (got ${backedOffCooldown}s)`);
  assert.equal(backedOffCooldown, 16, 'First backoff should double the cooldown from 8s to 16s');

  // Second failure should back off further
  // Force time advance by resetting lastTriggerTime to past
  await evaluateTemperature({ temperature: 31.5, humidity: 60 }); // Within 16s -> ignored
  assert.equal(getEffectiveCooldown(), 16, 'Ignored trigger during backoff should not increase backoff');

  _resetAutomationStateForTesting();
});

test('A3: Climate guard state initialises without phantom values', () => {
  const state = getClimateGuardState();
  assert.ok(state.config);
  assert.equal(state.config.isEnabled, true);
  if (state.climate) {
    assert.equal(state.climate.zone, 'Bedroom', 'Zone must be Bedroom consistent with firmware');
  }
});

test('A4 & Criterion 4: Scene run with ESP32 offline returns confirmed:false and leaves reportedState unchanged', async () => {
  resetEspPresence();
  recordEspOffline();

  await ApplianceRepo.update('light-001', {
    desiredState: { power: false },
    reportedState: { power: false }
  });
  await ApplianceRepo.update('fan-001', {
    desiredState: { power: false },
    reportedState: { power: false }
  });

  const testScene = {
    id: 'scene-offline-test',
    name: 'Evening Chill Scene',
    description: 'Turn on light and fan',
    triggerType: 'time',
    triggerConfig: { time: '18:00' },
    actions: [
      { applianceId: 'light-001', payload: { power: true, brightness: 75 } },
      { applianceId: 'fan-001', payload: { power: true, speed: 50 } }
    ],
    isEnabled: true
  };
  await AutomationRepo.create(testScene);

  const req = {
    params: { id: 'scene-offline-test' },
    user: { id: 'u1', role: 'admin' }
  };
  const res = createMockRes();

  await runAutomationManual(req, res);

  assert.equal(res.getStatusCode(), 200);
  const body = res.getBody();
  assert.equal(body.success, true);
  assert.equal(body.confirmed, false, 'confirmed must be false when ESP32 is offline');
  assert.equal(body.results.length, 2);

  for (const actResult of body.results) {
    assert.equal(actResult.confirmed, false, `Action on ${actResult.applianceId} must return confirmed: false`);
    assert.equal(actResult.via, 'none');
  }

  const light = await ApplianceRepo.findById('light-001');
  assert.equal(light.reportedState.power, false, 'light reportedState.power must remain false');

  const fan = await ApplianceRepo.findById('fan-001');
  assert.equal(fan.reportedState.power, false, 'fan reportedState.power must remain false');

  assert.equal(light.desiredState.power, true);
  assert.equal(fan.desiredState.power, true);

  await AutomationRepo.delete('scene-offline-test');
});

test('A5: Startup validation fails fast when required security/broker environment variables are missing', () => {
  const completeEnv = {
    JWT_SECRET: 'jwt_sec_123',
    MQTT_BACKEND_USER: 'user',
    MQTT_BACKEND_PASS: 'pass',
    ESP32_API_KEY: 'key',
    MQTT_DEVICES: 'esp32-node-01'
  };
  const validCheck = validateRequiredEnv(completeEnv);
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.missing.length, 0);

  for (const key of REQUIRED_ENV_VARS) {
    const missingOne = { ...completeEnv };
    delete missingOne[key];
    const check = validateRequiredEnv(missingOne);
    assert.equal(check.valid, false, `${key} missing should fail validation`);
    assert.ok(check.missing.includes(key), `${key} must be in missing list`);
  }

  const whitespaceEnv = { ...completeEnv, MQTT_BACKEND_PASS: '   ' };
  const wsCheck = validateRequiredEnv(whitespaceEnv);
  assert.equal(wsCheck.valid, false);
  assert.ok(wsCheck.missing.includes('MQTT_BACKEND_PASS'));
});

test('Item 1: Repeated identical power updates add no entries to transitions', () => {
  resetEnergyForTesting();

  // First power update: turn ON
  const e1 = recordPowerTransition({ applianceId: 'light-dedupe-test', power: true, energyRating: 60 });
  assert.ok(e1 !== null, 'Initial ON update should be recorded');

  // 10 repeated identical power ON updates
  for (let i = 0; i < 10; i++) {
    const res = recordPowerTransition({ applianceId: 'light-dedupe-test', power: true, energyRating: 60 });
    assert.equal(res, null, `Identical power update #${i + 1} must return null`);
  }

  // Turn OFF
  const eOff = recordPowerTransition({ applianceId: 'light-dedupe-test', power: false, energyRating: 60 });
  assert.ok(eOff !== null, 'Power state change (ON -> OFF) must be recorded');

  // Repeated identical OFF updates
  for (let i = 0; i < 5; i++) {
    const res = recordPowerTransition({ applianceId: 'light-dedupe-test', power: false, energyRating: 60 });
    assert.equal(res, null, `Repeated OFF update #${i + 1} must return null`);
  }

  resetEnergyForTesting();
});

test('Item 1: State survives a simulated restart and 3h at 75W integrates to ~0.225 kWh after reload', () => {
  resetEnergyForTesting();

  const now = Date.now();
  const threeHoursAgo = new Date(now - 3 * 3600 * 1000).toISOString();
  const finishTime = new Date(now).toISOString();

  // Record 3h run at 75W
  recordPowerTransition({
    applianceId: 'fan-test-01',
    power: true,
    energyRating: 75,
    timestamp: threeHoursAgo
  });
  recordPowerTransition({
    applianceId: 'fan-test-01',
    power: false,
    energyRating: 75,
    timestamp: finishTime
  });

  // Flush debounced writes to disk
  flushTransitions();

  // Simulate server restart by reloading transitions from disk into fresh state
  reloadEnergyForTesting();

  // Test integration over the exact 3-hour window
  const windowKwh = integrateEnergyKwh(
    [
      { applianceId: 'fan-test-01', power: true, timestamp: threeHoursAgo },
      { applianceId: 'fan-test-01', power: false, timestamp: finishTime }
    ],
    75,
    threeHoursAgo,
    finishTime
  );
  assert.equal(+windowKwh.toFixed(3), 0.225, '3h at 75W should integrate to 0.225 kWh');

  // Test that metrics exist and monthKwh reflects the usage after reload
  const testAppliances = [{ id: 'fan-test-01', name: 'Test Fan', type: 'fan', energyRating: 75, reportedState: { power: false } }];
  const metrics = getEnergyMetrics(testAppliances);

  assert.ok(metrics.monthKwh !== null, 'Monthly metrics should exist after reload');
  assert.equal(metrics.monthKwh, 0.23, '3h at 75W in the current month integrates to 0.23 kWh');

  resetEnergyForTesting();
});

test('Item 4: Live watts drops 2W standby when off, marks dailyKwh nominal, and defaults to INR currency', async () => {
  resetEnergyForTesting();

  const appliances = [
    { id: 'light-001', name: 'Living Room Light', type: 'light', energyRating: 60, reportedState: { power: false } },
    { id: 'tv-001', name: 'Living Room TV', type: 'tv', energyRating: 120, reportedState: { power: false } }
  ];

  const idleMetrics = getEnergyMetrics(appliances);
  // With both appliances off, totalLiveWatts must be strictly 0 (no 2W phantom standby in live watts)
  assert.equal(idleMetrics.totalLiveWatts, 0, 'Live watts should be 0 when all appliances are off');
  assert.equal(idleMetrics.currency, 'INR', 'Currency must default to INR');
  assert.equal(idleMetrics.energySource, 'estimated_from_rated_power');

  // Verify breakdown properties
  for (const item of idleMetrics.deviceBreakdown) {
    assert.equal(item.powerWatts, 0);
    assert.equal(item.status, 'idle');
    assert.equal(item.dailyKwhNominal, true);
    assert.equal(item.isNominal, true);
    assert.equal(item.nominalDailyKwh, 0);
  }

  // Turn TV ON
  const runningAppliances = [
    { id: 'light-001', name: 'Living Room Light', type: 'light', energyRating: 60, reportedState: { power: false } },
    { id: 'tv-001', name: 'Living Room TV', type: 'tv', energyRating: 120, reportedState: { power: true } }
  ];
  const activeMetrics = getEnergyMetrics(runningAppliances);
  assert.equal(activeMetrics.totalLiveWatts, 120, 'Live watts should strictly equal 120W rated load of running TV');

  const tvBreakdown = activeMetrics.deviceBreakdown.find((d) => d.id === 'tv-001');
  assert.equal(tvBreakdown.status, 'active');
  assert.equal(tvBreakdown.powerWatts, 120);
  // Nominal 8h run: (120 * 8) / 1000 = 0.96 kWh
  assert.equal(tvBreakdown.nominalDailyKwh, 0.96);
  assert.equal(tvBreakdown.dailyKwhNominal, true);

  resetEnergyForTesting();
});

test('B2: SensorRepo rejects NaN, undefined, and out-of-range temperature / humidity readings', async () => {
  const nanTemp = await SensorRepo.addReading({
    sensorType: 'room_temperature',
    temperature: NaN,
    humidity: 50,
    unit: '°C'
  });
  assert.equal(nanTemp, null, 'NaN temperature must be rejected');

  const tooHighTemp = await SensorRepo.addReading({
    sensorType: 'room_temperature',
    temperature: 95.0,
    humidity: 50,
    unit: '°C'
  });
  assert.equal(tooHighTemp, null, 'Temperature above 80°C must be rejected');

  const tooLowTemp = await SensorRepo.addReading({
    sensorType: 'room_temperature',
    temperature: -50.0,
    humidity: 50,
    unit: '°C'
  });
  assert.equal(tooLowTemp, null, 'Temperature below -40°C must be rejected');

  const invalidHumLow = await SensorRepo.addReading({
    sensorType: 'room_temperature',
    temperature: 25.0,
    humidity: -5,
    unit: '°C'
  });
  assert.equal(invalidHumLow, null, 'Humidity below 0% must be rejected');

  const invalidHumHigh = await SensorRepo.addReading({
    sensorType: 'room_temperature',
    temperature: 25.0,
    humidity: 105,
    unit: '°C'
  });
  assert.equal(invalidHumHigh, null, 'Humidity above 100% must be rejected');

  const validReading = await SensorRepo.addReading({
    sensorType: 'room_temperature',
    applianceId: 'room-001',
    temperature: 26.5,
    readingValue: 26.5,
    humidity: 55.0,
    unit: '°C',
    timestamp: new Date().toISOString()
  });
  assert.ok(validReading !== null, 'Valid sensor reading within range must be accepted');
  assert.equal(validReading.temperature, 26.5);
  assert.equal(validReading.humidity, 55.0);
});

test('ESP32 presence: recordEspMqttActivity/Availability with deviceId marks system and device online for voice assistant', async () => {
  resetEspPresence();
  resetVoiceSessions();

  // Initially completely offline
  assert.equal(isEspOnline(), false);
  assert.equal(getEspPresence().isOnline, false);

  // Voice assistant without mock should report disconnected
  const voice = createVoiceService({
    listAppliances: async () => [
      { id: 'light-001', name: 'Hall Light', type: 'light', room: 'Hall', deviceId: 'esp32-node-02', reportedState: { power: false } },
      { id: 'light-002', name: 'Bedroom Light', type: 'light', room: 'Bedroom', deviceId: 'esp32-node-01', reportedState: { power: false } }
    ],
    sendAndConfirm: async (id) => ({ confirmed: true, via: 'mqtt', appliance: { id, reportedState: { power: true } } })
  });

  const rOffline = await voice.handleCommand({ text: 'Is the ESP32 connected?' });
  assert.match(rOffline.reply, /^No, your ESP32 is currently disconnected/);

  // Now simulate ESP32 Node 1 publishing MQTT heartbeat (with deviceId)
  recordEspMqttActivity('esp32-node-01');
  recordEspMqttAvailability('online', 'esp32-node-01');

  // Verify global presence and node 1 presence
  assert.equal(isEspOnline(), true, 'Global isEspOnline must be true after node 1 reports activity');
  assert.equal(getEspPresence().isOnline, true, 'Global getEspPresence.isOnline must be true');
  assert.equal(isEspOnline('esp32-node-01'), true, 'Node 1 isEspOnline must be true');
  assert.equal(isEspOnline('esp32-node-02'), false, 'Node 2 isEspOnline must be false before it reports');

  // Voice assistant should now say ESP32 is connected!
  const rOnline = await voice.handleCommand({ text: 'Is the ESP32 connected?' });
  assert.equal(rOnline.reply, 'Yes, your ESP32 is connected.');

  // Command targeting bedroom light (Node 1) should succeed
  const rBedroom = await voice.handleCommand({ text: 'turn on bedroom light' });
  assert.equal(rBedroom.status, 'ok');

  // Command targeting hall light (Node 2, which is offline) should refuse
  const rHall = await voice.handleCommand({ text: 'turn on hall light' });
  assert.equal(rHall.status, 'failed');
  assert.equal(rHall.reply, 'Your ESP32 is currently disconnected. I cannot execute this command.');

  // Now Node 2 connects as well
  recordEspMqttActivity('esp32-node-02');
  recordEspMqttAvailability('online', 'esp32-node-02');
  assert.equal(isEspOnline('esp32-node-02'), true);

  const rHall2 = await voice.handleCommand({ text: 'turn on hall light' });
  assert.equal(rHall2.status, 'ok');

  // Clean up
  resetEspPresence();
  resetVoiceSessions();
});
