import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_validation_key_12345';
process.env.OFFLINE_MODE = 'true';
process.env.INITIAL_ADMIN_EMAIL = 'admin@smarthome.io';
process.env.INITIAL_ADMIN_PASSWORD = 'admin123';

import { login } from '../src/controllers/authController.js';
import { requireAdmin, generateToken, verifyToken } from '../src/middleware/authMiddleware.js';
import {
  getAllAppliances,
  getApplianceById,
  createAppliance
} from '../src/controllers/applianceController.js';
import {
  createAutomation,
  updateAutomation,
  deleteAutomation,
  runAutomationManual,
  updateClimateGuard
} from '../src/controllers/automationController.js';
import { getEnergyOverview } from '../src/controllers/sensorController.js';
import { getCommandsByAppliance } from '../src/controllers/irController.js';
import { getDeviceStatus, registerDevice } from '../src/controllers/deviceController.js';
import { isValidId } from '../src/utils/validation.js';
import { UserRepo, ApplianceRepo, AutomationRepo } from '../src/models/repo.js';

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

test('Fix 1: authController.login() backdoor is removed and password is not overwritten', async () => {
  const salt = await bcrypt.genSalt(10);
  const correctPass = 'SuperSecretP@ssw0rd123';
  const originalHash = await bcrypt.hash(correctPass, salt);

  const testUser = {
    id: 'user-fix1-test',
    email: 'admin@smarthome.io',
    name: 'Admin User',
    passwordHash: originalHash,
    role: 'admin'
  };

  const existing = await UserRepo.findByEmail(testUser.email);
  if (existing) {
    await UserRepo.update(existing.id, { passwordHash: originalHash });
  } else {
    await UserRepo.create(testUser);
  }

  // Attempt login with backdoor password 'admin123' (or 'Admin123')
  const failReq = {
    body: {
      email: 'admin@smarthome.io',
      password: 'admin123'
    }
  };
  const failRes = createMockRes();
  await login(failReq, failRes);

  assert.equal(failRes.getStatusCode(), 401, 'Should return 401 when using INITIAL_ADMIN_PASSWORD fallback');
  assert.equal(failRes.getBody().success, false);

  // Verify hash was NOT overwritten in database
  const userAfter = await UserRepo.findByEmail('admin@smarthome.io');
  assert.equal(userAfter.passwordHash, originalHash, 'Password hash must NOT be modified by failed backdoor attempts');

  // Verify normal login with the real password succeeds
  const successReq = {
    body: {
      email: 'admin@smarthome.io',
      password: correctPass
    }
  };
  const successRes = createMockRes();
  await login(successReq, successRes);

  assert.equal(successRes.getStatusCode(), 200, 'Should return 200 with valid password');
  assert.equal(successRes.getBody().success, true);
  assert.ok(successRes.getBody().token, 'Token must be issued');
});

test('Fix 3: requireAdmin middleware enforces admin role', () => {
  const adminReq = { user: { id: 'admin-1', role: 'admin' } };
  const userReq = { user: { id: 'user-1', role: 'user' } };
  const anonReq = {};

  let adminNext = false;
  requireAdmin(adminReq, createMockRes(), () => { adminNext = true; });
  assert.equal(adminNext, true, 'Admin should be permitted');

  let userNext = false;
  const userRes = createMockRes();
  requireAdmin(userReq, userRes, () => { userNext = true; });
  assert.equal(userNext, false, 'Regular user should NOT be permitted');
  assert.equal(userRes.getStatusCode(), 403);

  let anonNext = false;
  const anonRes = createMockRes();
  requireAdmin(anonReq, anonRes, () => { anonNext = true; });
  assert.equal(anonNext, false, 'Unauthenticated request should NOT be permitted');
  assert.equal(anonRes.getStatusCode(), 403);
});

test('Fix 3: Resource scoping to req.user.id (appliances and automations)', async () => {
  // Create an appliance owned by user-alpha
  const alphaAppliance = {
    id: 'light-alpha-001',
    userId: 'user-alpha',
    name: 'Alpha Bedroom Light',
    type: 'light',
    room: 'Bedroom',
    deviceId: 'esp32-node-01',
    reportedState: { power: false },
    desiredState: { power: false }
  };
  await ApplianceRepo.create(alphaAppliance);

  // User Beta tries to read Alpha's appliance -> 403
  const betaReq = {
    params: { id: 'light-alpha-001' },
    user: { id: 'user-beta', role: 'user' }
  };
  const betaRes = createMockRes();
  await getApplianceById(betaReq, betaRes);
  assert.equal(betaRes.getStatusCode(), 403, 'Non-owner must be forbidden from accessing appliance');

  // Admin tries to read Alpha's appliance -> 200
  const adminReq = {
    params: { id: 'light-alpha-001' },
    user: { id: 'admin-root', role: 'admin' }
  };
  const adminRes = createMockRes();
  await getApplianceById(adminReq, adminRes);
  assert.equal(adminRes.getStatusCode(), 200, 'Admin must be allowed to access any appliance');

  // Automation rule scoping
  const alphaRule = {
    id: 'auto-alpha-001',
    userId: 'user-alpha',
    name: 'Alpha Evening Rule',
    triggerType: 'time',
    triggerConfig: { time: '18:00' },
    actions: [{ applianceId: 'light-alpha-001', action: 'set', payload: { power: true } }],
    isEnabled: true
  };
  await AutomationRepo.create(alphaRule);

  // User Beta tries to update Alpha's rule -> 403
  const betaUpdateReq = {
    params: { id: 'auto-alpha-001' },
    body: { name: 'Hacked Rule Name' },
    user: { id: 'user-beta', role: 'user' }
  };
  const betaUpdateRes = createMockRes();
  await updateAutomation(betaUpdateReq, betaUpdateRes);
  assert.equal(betaUpdateRes.getStatusCode(), 403, 'Non-owner must be forbidden from updating automation rule');

  // User Beta tries to delete Alpha's rule -> 403
  const betaDeleteReq = {
    params: { id: 'auto-alpha-001' },
    user: { id: 'user-beta', role: 'user' }
  };
  const betaDeleteRes = createMockRes();
  await deleteAutomation(betaDeleteReq, betaDeleteRes);
  assert.equal(betaDeleteRes.getStatusCode(), 403, 'Non-owner must be forbidden from deleting automation rule');
});

test('Fix 4: Whitelist and validate updateAutomation payload', async () => {
  const rule = {
    id: 'auto-whitelist-01',
    userId: 'user-wl',
    name: 'Original Rule',
    triggerType: 'time',
    triggerConfig: { time: '12:00' },
    actions: [{ applianceId: 'light-001', action: 'set', payload: { power: true } }],
    isEnabled: true
  };
  await AutomationRepo.create(rule);

  // Invalid triggerType
  const badTypeReq = {
    params: { id: 'auto-whitelist-01' },
    body: { triggerType: 'malicious_type' },
    user: { id: 'user-wl', role: 'user' }
  };
  const badTypeRes = createMockRes();
  await updateAutomation(badTypeReq, badTypeRes);
  assert.equal(badTypeRes.getStatusCode(), 400, 'Invalid triggerType must return 400');

  // Invalid actions type
  const badActionsReq = {
    params: { id: 'auto-whitelist-01' },
    body: { actions: 'not-an-array' },
    user: { id: 'user-wl', role: 'user' }
  };
  const badActionsRes = createMockRes();
  await updateAutomation(badActionsReq, badActionsRes);
  assert.equal(badActionsRes.getStatusCode(), 400, 'Invalid actions must return 400');

  // Valid update
  const goodReq = {
    params: { id: 'auto-whitelist-01' },
    body: { name: 'Valid Updated Rule', isEnabled: false },
    user: { id: 'user-wl', role: 'user' }
  };
  const goodRes = createMockRes();
  await updateAutomation(goodReq, goodRes);
  assert.equal(goodRes.getStatusCode(), 200, 'Valid updates must succeed');
  assert.equal(goodRes.getBody().data.name, 'Valid Updated Rule');
  assert.equal(goodRes.getBody().data.isEnabled, false);
});

test('Fix 5: ID validation helper rejects malformed IDs across controllers', async () => {
  assert.equal(isValidId('light-001'), true);
  assert.equal(isValidId('esp32_bedroom_01'), true);
  assert.equal(isValidId('../../etc/passwd'), false);
  assert.equal(isValidId('id with spaces'), false);
  assert.equal(isValidId('bad$char'), false);
  assert.equal(isValidId('a'.repeat(65)), false);

  // applianceController: getApplianceById with malformed id
  const badAppReq = { params: { id: '../malicious-id' } };
  const badAppRes = createMockRes();
  await getApplianceById(badAppReq, badAppRes);
  assert.equal(badAppRes.getStatusCode(), 400, 'Malformed appliance ID must return 400');

  // applianceController: createAppliance with malformed deviceId
  const badDevReq = {
    body: { name: 'Lamp', type: 'light', room: 'Hall', deviceId: 'esp32/injection;drop' }
  };
  const badDevRes = createMockRes();
  await createAppliance(badDevReq, badDevRes);
  assert.equal(badDevRes.getStatusCode(), 400, 'Malformed deviceId in createAppliance must return 400');

  // irController: getCommandsByAppliance with malformed applianceId
  const badIrReq = { params: { applianceId: 'bad id with space' } };
  const badIrRes = createMockRes();
  await getCommandsByAppliance(badIrReq, badIrRes);
  assert.equal(badIrRes.getStatusCode(), 400, 'Malformed applianceId in IR controller must return 400');

  // deviceController: getDeviceStatus with malformed id
  const badStatusReq = { params: { id: 'bad%20id$!' } };
  const badStatusRes = createMockRes();
  await getDeviceStatus(badStatusReq, badStatusRes);
  assert.equal(badStatusRes.getStatusCode(), 400, 'Malformed device ID in deviceController must return 400');

  // deviceController: registerDevice with malformed espIdentifier
  const badRegReq = { body: { name: 'ESP32 Room', espIdentifier: 'esp:id:invalid;' } };
  const badRegRes = createMockRes();
  await registerDevice(badRegReq, badRegRes);
  assert.equal(badRegRes.getStatusCode(), 400, 'Malformed espIdentifier must return 400');
});

test('Fix 6: Prevent query-operator injection in getAllAppliances', async () => {
  // Pass MongoDB query object like { $ne: null }
  const injectionReq = {
    query: {
      room: { $ne: null }
    }
  };
  const injectionRes = createMockRes();
  await getAllAppliances(injectionReq, injectionRes);
  assert.equal(injectionRes.getStatusCode(), 400, 'Object passed in query must return 400 Bad Request');

  // Pass array query parameter
  const arrayReq = {
    query: {
      type: ['light', 'fan']
    }
  };
  const arrayRes = createMockRes();
  await getAllAppliances(arrayReq, arrayRes);
  assert.equal(arrayRes.getStatusCode(), 400, 'Array passed in query must return 400 Bad Request');

  // Safe string parameters must succeed
  const safeReq = {
    query: {
      room: 'Living Room',
      type: 'light'
    }
  };
  const safeRes = createMockRes();
  await getAllAppliances(safeReq, safeRes);
  assert.equal(safeRes.getStatusCode(), 200, 'Safe string parameters must return 200');
  assert.equal(safeRes.getBody().success, true);
});

test('Fix 7: JWT algorithm pinned to HS256', () => {
  const token = generateToken({ id: 'user-jwt-1', email: 'jwt@smarthome.io', role: 'user' });
  const decoded = verifyToken(token);
  assert.equal(decoded.id, 'user-jwt-1');

  // Tampering with token header or payload should fail
  assert.throws(() => {
    verifyToken(token + 'tamper');
  });
});

test('Security: createAutomation, runAutomationManual, updateClimateGuard & getEnergyOverview enforce validation and user scoping', async () => {
  // 1. createAutomation rejects invalid triggerType
  const badCreateReq = {
    body: {
      name: 'Bad Rule',
      triggerType: 'invalid_trigger',
      actions: [{ applianceId: 'light-001', payload: { power: true } }]
    },
    user: { id: 'user-sec-1', role: 'user' }
  };
  const badCreateRes = createMockRes();
  await createAutomation(badCreateReq, badCreateRes);
  assert.equal(badCreateRes.getStatusCode(), 400);

  // 2. runAutomationManual blocks non-admin from controlling another user's appliance
  await ApplianceRepo.create({
    id: 'light-owner-a',
    userId: 'owner-a',
    name: 'Owner A Light',
    type: 'light',
    room: 'Hall',
    deviceId: 'esp32-node-01',
    reportedState: { power: false },
    desiredState: { power: false }
  });
  await AutomationRepo.create({
    id: 'auto-owner-b',
    userId: 'owner-b',
    name: 'Cross-user Rule',
    triggerType: 'time',
    triggerConfig: { time: '08:00' },
    actions: [{ applianceId: 'light-owner-a', payload: { power: true } }],
    isEnabled: true
  });

  const runReq = {
    params: { id: 'auto-owner-b' },
    user: { id: 'owner-b', role: 'user' }
  };
  const runRes = createMockRes();
  await runAutomationManual(runReq, runRes);
  assert.equal(runRes.getStatusCode(), 200);
  assert.equal(runRes.getBody().confirmed, false);
  assert.equal(runRes.getBody().results[0].reason, 'forbidden');

  // 3. updateClimateGuard validates bounds and ignores unknown keys
  const badGuardReq = {
    body: { highThreshold: 999 },
    user: { id: 'admin-root', role: 'admin' }
  };
  const badGuardRes = createMockRes();
  await updateClimateGuard(badGuardReq, badGuardRes);
  assert.equal(badGuardRes.getStatusCode(), 400);

  const okGuardReq = {
    body: { highThreshold: 27, unknownInjectedField: 'evil' },
    user: { id: 'admin-root', role: 'admin' }
  };
  const okGuardRes = createMockRes();
  await updateClimateGuard(okGuardReq, okGuardRes);
  assert.equal(okGuardRes.getStatusCode(), 200);
  assert.equal(okGuardRes.getBody().data.highThreshold, 27);
  assert.equal(okGuardRes.getBody().data.unknownInjectedField, undefined);

  // 4. getEnergyOverview scopes to req.user.id for non-admin
  const energyReq = { user: { id: 'owner-a', role: 'user' } };
  const energyRes = createMockRes();
  await getEnergyOverview(energyReq, energyRes);
  assert.equal(energyRes.getStatusCode(), 200);
  const ids = energyRes.getBody().data.deviceBreakdown.map((d) => d.id);
  assert.ok(ids.includes('light-owner-a'));
  assert.ok(!ids.includes('light-alpha-001'));
});
