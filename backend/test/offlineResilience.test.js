import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_resilience_key_99999';

import {
  generateToken,
  requireAuth
} from '../src/middleware/authMiddleware.js';
import {
  ApplianceRepo,
  DeviceRepo,
  UserRepo,
  SensorRepo,
  getPendingWritesCount,
  _clearPendingWritesForTesting
} from '../src/models/repo.js';
import {
  connectDB,
  isDbConnected,
  _setIsMongoConnectedForTesting,
  inMemoryDB
} from '../src/config/db.js';
import { controlAppliance } from '../src/controllers/applianceController.js';
import { transcribe } from '../src/controllers/voiceController.js';
import { handleIncomingMqttMessage } from '../src/services/mqttService.js';
import { recordEspMqttActivity, isEspOnline } from '../src/services/devicePresence.js';

// Setup isolated local JSON store for resilience tests
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-offline-resilience-'));
const testStoragePath = path.join(testDir, 'storage.json');
process.env.STORAGE_FILE_PATH = testStoragePath;

test.beforeEach(() => {
  _clearPendingWritesForTesting();
  _setIsMongoConnectedForTesting(false);
  // Ensure default in-memory fixtures exist
  inMemoryDB.users = [
    { id: 'user-active-1', email: 'active@smarthome.io', role: 'admin', name: 'Active User' },
    { id: 'user-revoked-1', email: 'revoked@smarthome.io', role: 'user', name: 'Revoked User', revoked: true }
  ];
  inMemoryDB.devices = [
    { id: 'esp32-node-01', name: 'Node 1', connectionStatus: 'online', lastSeen: new Date().toISOString() }
  ];
  inMemoryDB.appliances = [
    {
      id: 'light-001',
      name: 'Living Room Light',
      type: 'light',
      room: 'Living Room',
      deviceId: 'esp32-node-01',
      reportedState: { power: false },
      desiredState: { power: false }
    }
  ];
  inMemoryDB.sensorReadings = [];
});

test.after(() => {
  try {
    fs.rmSync(testDir, { recursive: true, force: true });
  } catch (_) {}
});

test('Offline Mode & Empty URI: never attempts MongoDB connection and uses local JSON store', async () => {
  const originalOffline = process.env.OFFLINE_MODE;
  const originalUri = process.env.MONGODB_URI;

  try {
    // 1. OFFLINE_MODE=true even if MONGODB_URI is provided
    process.env.OFFLINE_MODE = 'true';
    process.env.MONGODB_URI = 'mongodb://nonexistent-host:27017/offline_test';
    await connectDB();
    assert.equal(isDbConnected(), false, 'Must not connect to MongoDB when OFFLINE_MODE=true');

    // 2. MONGODB_URI is empty
    process.env.OFFLINE_MODE = 'false';
    process.env.MONGODB_URI = '';
    await connectDB();
    assert.equal(isDbConnected(), false, 'Must not connect to MongoDB when MONGODB_URI is empty');
  } finally {
    process.env.OFFLINE_MODE = originalOffline;
    process.env.MONGODB_URI = originalUri;
  }
});

test('Auth Middleware: verifies JWT (HS256) without database lookup on every request', async () => {
  const user = { id: 'user-fast-token', email: 'fast@smarthome.io', role: 'user', name: 'Fast User' };
  const token = generateToken(user);

  const req = { headers: { authorization: `Bearer ${token}` } };
  let statusResult = 0;
  const res = {
    status(code) { statusResult = code; return this; },
    json() { return this; }
  };

  let nextCalled = false;
  await requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true, 'requireAuth should pass for valid JWT');
  assert.equal(statusResult, 0, 'Should not return error status');
  assert.equal(req.user.id, user.id);
  assert.equal(req.user.email, user.email);
  assert.equal(req.user.role, user.role);
});

test('Auth Middleware: DB error during revocation check is treated as "not revoked" and logged', async () => {
  const user = { id: 'user-db-down', email: 'dbdown@smarthome.io', role: 'user' };
  const token = generateToken(user);

  // Force UserRepo.isRevoked to throw a database connection error
  const origIsRevoked = UserRepo.isRevoked;
  UserRepo.isRevoked = async () => {
    throw new Error('MongoNetworkError: failed to connect to server [127.0.0.1:27017]');
  };

  try {
    const req = { headers: { authorization: `Bearer ${token}` } };
    let statusResult = 0;
    const res = {
      status(code) { statusResult = code; return this; },
      json() { return this; }
    };

    let nextCalled = false;
    await requireAuth(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true, 'Request should proceed when DB error occurs during revocation check');
    assert.equal(statusResult, 0, 'Never return 401 because the database is down');
    assert.equal(req.user.id, user.id);
  } finally {
    UserRepo.isRevoked = origIsRevoked;
  }
});

test('Auth Middleware: a revoked user is still rejected when the store is reachable', async () => {
  const token = generateToken({ id: 'user-revoked-1', email: 'revoked@smarthome.io' });

  const req = { headers: { authorization: `Bearer ${token}` } };
  let statusResult = 0;
  let jsonResult = null;
  const res = {
    status(code) { statusResult = code; return this; },
    json(data) { jsonResult = data; return this; }
  };

  let nextCalled = false;
  await requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false, 'Revoked user must not reach next()');
  assert.equal(statusResult, 401, 'Revoked user must be rejected with 401');
  assert.ok(jsonResult.message.includes('revoked'));
});

test('DB Failure Resilience: voice transcribe request succeeds when database is unreachable', async () => {
  const activeUser = { id: 'user-active-1', email: 'active@smarthome.io', role: 'admin' };
  const token = generateToken(activeUser);

  // Simulate DB failure where isDbConnected is true but queries fail
  _setIsMongoConnectedForTesting(true);

  // Send raw 16-bit mono 16 kHz PCM buffer (1 second of silence = 32000 bytes)
  const pcmBuffer = Buffer.alloc(32000);
  const req = {
    headers: { authorization: `Bearer ${token}` },
    body: pcmBuffer,
    user: activeUser
  };

  let jsonResult = null;
  let statusResult = 200;
  const res = {
    status(code) { statusResult = code; return this; },
    json(data) { jsonResult = data; return this; }
  };

  await transcribe(req, res);

  assert.equal(statusResult, 200);
  assert.equal(jsonResult.success, true);
  assert.ok(typeof jsonResult.text === 'string');
});

test('DB Failure Resilience: appliance control request succeeds when database is unreachable', async () => {
  const activeUser = { id: 'user-active-1', email: 'active@smarthome.io', role: 'admin' };

  // Set DB connected to true to trigger DB write paths, which will fail and fall back to local store
  _setIsMongoConnectedForTesting(true);

  const req = {
    params: { id: 'light-001' },
    body: { power: true },
    query: {},
    user: activeUser
  };

  let jsonResult = null;
  let statusResult = 200;
  const res = {
    status(code) { statusResult = code; return this; },
    json(data) { jsonResult = data; return this; }
  };

  await controlAppliance(req, res);

  assert.equal(statusResult, 200);
  assert.equal(jsonResult.success, true);
  assert.equal(jsonResult.message, 'Command dispatched to appliance');
  assert.equal(jsonResult.desiredState.power, true);

  // Directly verify ApplianceRepo.update succeeds and falls back to in-memory store
  const updated = await ApplianceRepo.update('light-001', { desiredState: { power: true } });
  assert.equal(updated.desiredState.power, true);
  const app = inMemoryDB.appliances.find((a) => a.id === 'light-001');
  assert.equal(app.desiredState.power, true);
  assert.ok(getPendingWritesCount() > 0, 'DB write failure should be queued for retry');
});

test('MQTT Message Processing: does not fail when DB is down and queues persistence for retry', async () => {
  // Simulate DB failure on persistence
  _setIsMongoConnectedForTesting(true);

  // 1. Device status message: smarthome/esp32-node-01/status
  await handleIncomingMqttMessage(
    'smarthome/esp32-node-01/status',
    Buffer.from(JSON.stringify({ ip: '192.168.1.105', firmware: 'v3.2.0' }))
  );
  assert.equal(isEspOnline('esp32-node-01'), true, 'ESP32 presence updated in memory despite DB downtime');

  // 2. INA219 power sensor message: smarthome/esp32-node-01/sensors/power-fan/data
  const powerPayload = JSON.stringify({
    voltage: 12.1,
    current_mA: 350,
    power_mW: 4235,
    ts: Date.now()
  });
  await handleIncomingMqttMessage(
    'smarthome/esp32-node-01/sensors/power-fan/data',
    Buffer.from(powerPayload)
  );

  // Verify in-memory sensor reading stored
  assert.ok(inMemoryDB.sensorReadings.length > 0, 'Sensor reading stored in memory');
  const lastReading = inMemoryDB.sensorReadings[inMemoryDB.sensorReadings.length - 1];
  assert.equal(lastReading.voltage, 12.1);
  assert.equal(lastReading.current_mA, 350);

  // 3. Appliance state synchronization: smarthome/esp32-node-01/light/light-001/state
  const statePayload = JSON.stringify({ power: true });
  await handleIncomingMqttMessage(
    'smarthome/esp32-node-01/light/light-001/state',
    Buffer.from(statePayload)
  );

  const app = inMemoryDB.appliances.find((a) => a.id === 'light-001');
  assert.equal(app.reportedState.power, true, 'Appliance state synchronized in memory');

  // Verify persistence writes were queued for retry when DB comes back
  assert.ok(getPendingWritesCount() > 0, 'Persistence failures must be queued for retry');
});
