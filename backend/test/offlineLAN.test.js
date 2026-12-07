import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_validation_key_12345';
process.env.OFFLINE_MODE = 'true';
process.env.ALLOW_REGISTRATION = 'false';

import { isEspOnline, recordEspMqttActivity, recordEspOffline, resetEspPresence } from '../src/services/devicePresence.js';
import { getDevices } from '../src/controllers/deviceController.js';
import { controlAppliance } from '../src/controllers/applianceController.js';
import { sendAndConfirm } from '../src/services/controlConfirmation.js';
import { mqttEvents, _setMqttClientForTesting } from '../src/services/mqttService.js';
import { register } from '../src/controllers/authController.js';

// Helper mock response builder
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

test('(a) ESP32 offline + broker up => /devices shows disconnected and control?wait=true returns confirmed:false', async () => {
  // Ensure broker is simulated up, but ESP32 presence has timed out / reset
  resetEspPresence();
  recordEspOffline();
  assert.equal(isEspOnline(), false, 'ESP32 presence should be false initially');

  // Check /devices controller
  const mockReq = {};
  const mockRes = createMockRes();
  await getDevices(mockReq, mockRes);

  const devicesBody = mockRes.getBody();
  assert.equal(mockRes.getStatusCode(), 200);
  assert.equal(devicesBody.success, true);
  assert.equal(devicesBody.espOnline, false);

  const gateway = devicesBody.data.find((d) => d.id === 'esp32-node-01');
  assert.ok(gateway, 'esp32-node-01 must be present in devices list');
  assert.equal(gateway.connectionStatus, 'offline', 'Gateway connectionStatus must be offline');
  assert.equal(gateway.status.connected, false, 'Gateway status.connected must be false');

  // Check control?wait=true fast-fails with confirmed: false
  const controlReq = {
    params: { id: 'light-001' },
    query: { wait: 'true' },
    body: { power: true }
  };
  const controlRes = createMockRes();
  await controlAppliance(controlReq, controlRes);

  assert.equal(controlRes.getStatusCode(), 503);
  const controlBody = controlRes.getBody();
  assert.equal(controlBody.success, false);
  assert.equal(controlBody.confirmed, false);
});

test('(b) MQTT command confirmed only after a matching state message', async () => {
  // Simulate active local MQTT client
  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  // Mark ESP32 presence online
  recordEspMqttActivity();
  assert.equal(isEspOnline(), true);

  // Send command and simulate matching state response from ESP32 after 40ms
  const confirmPromise = sendAndConfirm('light-001', { power: true, brightness: 75 }, { timeoutMs: 2000 });

  setTimeout(() => {
    mqttEvents.emit('state:light-001', { power: true, brightness: 75 });
  }, 40);

  const result = await confirmPromise;
  assert.equal(result.confirmed, true, 'Command should be confirmed by matching state message');
  assert.equal(result.via, 'mqtt');
  assert.ok(result.appliance);
  assert.equal(result.appliance.reportedState.power, true);
  assert.equal(result.appliance.reportedState.brightness, 75);

  _setMqttClientForTesting(null, false);
});

test('(c) Timeout path returns confirmed: false and reason: "timeout"', async () => {
  // Simulate active local MQTT client
  _setMqttClientForTesting({
    publish: (topic, msg, opts, cb) => {
      if (typeof opts === 'function') opts(null);
      else if (typeof cb === 'function') cb(null);
    }
  }, true);

  // Mark ESP32 presence online
  recordEspMqttActivity();
  assert.equal(isEspOnline(), true);

  // Send command with short timeout and emit NO matching state (or non-matching state)
  const confirmPromise = sendAndConfirm('light-001', { power: true, brightness: 90 }, { timeoutMs: 100 });

  // Emit a non-matching state message (e.g. power is still false)
  setTimeout(() => {
    mqttEvents.emit('state:light-001', { power: false, brightness: 0 });
  }, 20);

  const result = await confirmPromise;
  assert.equal(result.confirmed, false, 'Command should fail confirmation on mismatch/timeout');
  assert.equal(result.reason, 'timeout');

  _setMqttClientForTesting(null, false);
});

test('(d) Registration disabled policy rejects public registrations but allows admin', async () => {
  process.env.ALLOW_REGISTRATION = 'false';

  // 1. Unauthenticated / public registration attempt -> 403 Forbidden
  const publicReq = {
    body: {
      name: 'Unauthorized User',
      email: 'public@test.io',
      password: 'password123'
    }
  };
  const publicRes = createMockRes();
  await register(publicReq, publicRes);

  assert.equal(publicRes.getStatusCode(), 403);
  assert.equal(publicRes.getBody().success, false);
  assert.match(publicRes.getBody().message, /disabled/i);

  // 2. Authenticated Admin registration attempt -> 201 Created
  const adminReq = {
    user: { id: 'admin-001', role: 'admin' },
    body: {
      name: 'Authorized Device User',
      email: `device-user-${Date.now()}@test.io`,
      password: 'password123',
      role: 'user'
    }
  };
  const adminRes = createMockRes();
  await register(adminReq, adminRes);

  assert.equal(adminRes.getStatusCode(), 201);
  assert.equal(adminRes.getBody().success, true);
  assert.ok(adminRes.getBody().token);
});

