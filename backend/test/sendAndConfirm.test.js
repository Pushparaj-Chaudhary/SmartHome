import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_validation_key_12345';

import { sendAndConfirm, _setHttpSenderForTesting } from '../src/services/controlConfirmation.js';
import {
  recordEspHttpActivity,
  recordEspMqttActivity,
  recordEspOffline,
  resetEspPresence
} from '../src/services/devicePresence.js';
import { mqttEvents, _setMqttClientForTesting } from '../src/services/mqttService.js';

test('(a) HTTP-only ESP32 is confirmed via http', async () => {
  resetEspPresence();
  recordEspHttpActivity(); // Only HTTP is fresh

  _setHttpSenderForTesting(async (deviceType, payload) => {
    return {
      success: true,
      state: { power: true, brightness: 80 }
    };
  });

  const result = await sendAndConfirm('light-001', { power: true, brightness: 80 }, { timeoutMs: 1000 });

  assert.equal(result.confirmed, true, 'Command should confirm over HTTP');
  assert.equal(result.via, 'http');
  assert.equal(result.appliance.reportedState.power, true);
  assert.equal(result.appliance.reportedState.brightness, 80);

  _setHttpSenderForTesting(null);
});

test('(b) MQTT-only ESP32 is confirmed via mqtt', async () => {
  resetEspPresence();
  recordEspMqttActivity(); // Only MQTT is fresh

  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  const confirmPromise = sendAndConfirm('light-001', { power: true, brightness: 70 }, { timeoutMs: 1000 });

  setTimeout(() => {
    mqttEvents.emit('state:light-001', { power: true, brightness: 70 });
  }, 20);

  const result = await confirmPromise;
  assert.equal(result.confirmed, true, 'Command should confirm over MQTT');
  assert.equal(result.via, 'mqtt');
  assert.equal(result.appliance.reportedState.power, true);
  assert.equal(result.appliance.reportedState.brightness, 70);

  _setMqttClientForTesting(null, false);
});

test('(c) MQTT times out then HTTP confirms', async () => {
  resetEspPresence();
  recordEspMqttActivity();
  recordEspHttpActivity(); // Both channels are fresh

  // Fake MQTT: publishes successfully, but no state is emitted (times out)
  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  // Fake HTTP: succeeds with matching state
  _setHttpSenderForTesting(async (deviceType, payload) => {
    return {
      success: true,
      state: { power: true, brightness: 60 }
    };
  });

  // Short timeout: 150ms total budget (MQTT attempt gets ~75ms, then HTTP confirms immediately)
  const result = await sendAndConfirm('light-001', { power: true, brightness: 60 }, { timeoutMs: 150 });

  assert.equal(result.confirmed, true, 'Command should confirm over failover HTTP');
  assert.equal(result.via, 'http');
  assert.equal(result.appliance.reportedState.power, true);
  assert.equal(result.appliance.reportedState.brightness, 60);

  _setMqttClientForTesting(null, false);
  _setHttpSenderForTesting(null);
});

test('(d) both fail => confirmed:false', async () => {
  resetEspPresence();
  recordEspMqttActivity();
  recordEspHttpActivity(); // Both channels are fresh

  // Fake MQTT: times out
  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  // Fake HTTP: fails / no match
  _setHttpSenderForTesting(async () => {
    return { success: false, state: null };
  });

  const result = await sendAndConfirm('light-001', { power: true, brightness: 50 }, { timeoutMs: 150 });

  assert.equal(result.confirmed, false, 'Command confirmation should fail when both channels fail');
  assert.equal(result.via, 'none');

  _setMqttClientForTesting(null, false);
  _setHttpSenderForTesting(null);
});

test('(e) offline => immediate failure', async () => {
  resetEspPresence();
  recordEspOffline('all'); // Offline

  const startTime = Date.now();
  const result = await sendAndConfirm('light-001', { power: true });
  const duration = Date.now() - startTime;

  assert.equal(result.confirmed, false, 'Command should fail fast when offline');
  assert.equal(result.reason, 'offline');
  assert.equal(result.via, 'none');
  assert.match(result.error, /Device offline/i);
  assert.ok(duration < 50, `Expected immediate failure, took ${duration}ms`);
});

test('sendAndConfirm - throws error when appliance does not exist', async () => {
  await assert.rejects(
    async () => {
      await sendAndConfirm('non-existent-device-id-999', { power: true });
    },
    /not found/i
  );
});
