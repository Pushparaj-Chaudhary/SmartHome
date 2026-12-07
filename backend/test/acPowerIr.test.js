import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_validation_key_12345';

import { ApplianceRepo, IRRepo } from '../src/models/repo.js';
import { sendAndConfirm } from '../src/services/controlConfirmation.js';
import {
  recordEspMqttActivity,
  resetEspPresence
} from '../src/services/devicePresence.js';
import { mqttEvents, _setMqttClientForTesting } from '../src/services/mqttService.js';
import { createVoiceService, resetVoiceSessions } from '../src/services/voice/voiceService.js';

test('AC off -> dashboard ON -> AC starts (power: true)', async () => {
  resetEspPresence();
  recordEspMqttActivity('esp32-node-01');

  await ApplianceRepo.update('ac-001', {
    reportedState: { power: false, temperature: 24, targetTemperature: 24 }
  });

  let publishedTopic = '';
  let publishedMsg = null;

  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      publishedTopic = topic;
      publishedMsg = JSON.parse(msg);
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  const confirmPromise = sendAndConfirm('ac-001', { power: true }, { timeoutMs: 1000 });

  setTimeout(() => {
    mqttEvents.emit('state:ac-001', { power: true, temperature: 24, targetTemperature: 24, irTransmitted: true });
  }, 15);

  const result = await confirmPromise;
  assert.equal(result.confirmed, true);
  assert.equal(result.appliance.reportedState.power, true);
  assert.equal(publishedMsg.power, true);
  assert.equal(publishedMsg.action, 'on');

  _setMqttClientForTesting(null, false);
});

test('Dashboard OFF -> AC stops (power: false)', async () => {
  resetEspPresence();
  recordEspMqttActivity('esp32-node-01');

  await ApplianceRepo.update('ac-001', {
    reportedState: { power: true, temperature: 24, targetTemperature: 24 }
  });

  let publishedMsg = null;

  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      publishedMsg = JSON.parse(msg);
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  const confirmPromise = sendAndConfirm('ac-001', { power: false }, { timeoutMs: 1000 });

  setTimeout(() => {
    mqttEvents.emit('state:ac-001', { power: false, temperature: 24, targetTemperature: 24, irTransmitted: true });
  }, 15);

  const result = await confirmPromise;
  assert.equal(result.confirmed, true);
  assert.equal(result.appliance.reportedState.power, false);
  assert.equal(publishedMsg.power, false);

  _setMqttClientForTesting(null, false);
});

test('Send ON twice and OFF twice without desync', async () => {
  resetEspPresence();
  recordEspMqttActivity('esp32-node-01');

  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  // 1st ON
  let p = sendAndConfirm('ac-001', { power: true }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: true }), 10);
  let res = await p;
  assert.equal(res.appliance.reportedState.power, true);

  // 2nd ON (should stay true, not toggle)
  p = sendAndConfirm('ac-001', { power: true }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: true }), 10);
  res = await p;
  assert.equal(res.appliance.reportedState.power, true);

  // 1st OFF
  p = sendAndConfirm('ac-001', { power: false }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: false }), 10);
  res = await p;
  assert.equal(res.appliance.reportedState.power, false);

  // 2nd OFF (should stay false, not toggle)
  p = sendAndConfirm('ac-001', { power: false }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: false }), 10);
  res = await p;
  assert.equal(res.appliance.reportedState.power, false);

  _setMqttClientForTesting(null, false);
});

test('Prefer separate learned OFF code over derived one when present', async () => {
  resetEspPresence();
  recordEspMqttActivity('esp32-node-01');

  // Seed learned command with distinct powerOn and powerOff codes
  await IRRepo.save({
    id: 'ir-ac-pwr',
    applianceId: 'ac-001',
    buttonName: 'Power',
    buttonType: 'power',
    protocol: 'DAIKIN176',
    bits: 176,
    data: '0x111E00041817DA11',
    acState: '11DA2700D3300000',
    powerOn: {
      protocol: 'DAIKIN176',
      bits: 176,
      data: '0x111E00041817DA11',
      acState: '11DA2700D3300000' // ON frame
    },
    powerOff: {
      protocol: 'DAIKIN176',
      bits: 176,
      data: '0x111E00041817DA00',
      acState: '11DA2700D3200000' // Distinct OFF frame
    },
    isLearned: true
  });

  let lastPublished = null;
  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      lastPublished = JSON.parse(msg);
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  // Send OFF: should select powerOff frame
  let p = sendAndConfirm('ac-001', { power: false }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: false }), 10);
  await p;

  assert.equal(lastPublished.action, 'off');
  assert.equal(lastPublished.power, false);
  assert.equal(lastPublished.acState, '11DA2700D3200000', 'Should prefer learned powerOff code');

  // Send ON: should select powerOn frame
  p = sendAndConfirm('ac-001', { power: true }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: true }), 10);
  await p;

  assert.equal(lastPublished.action, 'on');
  assert.equal(lastPublished.power, true);
  assert.equal(lastPublished.acState, '11DA2700D3300000', 'Should prefer learned powerOn code');

  _setMqttClientForTesting(null, false);
});

test('Old single-code documents continue working cleanly with derived action', async () => {
  resetEspPresence();
  recordEspMqttActivity('esp32-node-01');

  // Single code document (legacy)
  await IRRepo.save({
    id: 'ir-ac-pwr',
    applianceId: 'ac-001',
    buttonName: 'Power',
    buttonType: 'power',
    protocol: 'DAIKIN176',
    bits: 176,
    data: '0x111E00041817DA11',
    acState: '11DA2700D3300000', // Only one frame saved
    powerOn: undefined,
    powerOff: undefined,
    isLearned: true
  });

  let lastPublished = null;
  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      lastPublished = JSON.parse(msg);
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  const p = sendAndConfirm('ac-001', { power: false }, { timeoutMs: 1000 });
  setTimeout(() => mqttEvents.emit('state:ac-001', { power: false }), 10);
  await p;

  assert.equal(lastPublished.action, 'off');
  assert.equal(lastPublished.power, false);
  assert.equal(lastPublished.acState, '11DA2700D3300000');

  _setMqttClientForTesting(null, false);
});

test('Voice "turn off the AC" dispatches power: false', async () => {
  resetVoiceSessions();
  const calls = [];
  const apps = [
    { id: 'ac-001', name: 'Inverter Climate AC', type: 'ac', room: 'Living Room', reportedState: { power: true, targetTemperature: 24 } }
  ];

  const svc = createVoiceService({
    listAppliances: async () => apps,
    sendAndConfirm: async (id, payload) => {
      calls.push({ id, payload });
      return { confirmed: true, via: 'esp32_ir_tx', appliance: { ...apps[0], reportedState: { ...apps[0].reportedState, ...payload } } };
    },
    getPresence: () => ({ isOnline: true }),
    getClimate: () => null
  });

  const res = await svc.handleCommand({ userId: 'u1', text: 'turn off the AC', lang: 'en' });
  assert.equal(res.status, 'ok');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].id, 'ac-001');
  assert.equal(calls[0].payload.power, false);
});
