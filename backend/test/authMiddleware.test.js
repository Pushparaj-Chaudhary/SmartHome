import test from 'node:test';
import assert from 'node:assert/strict';
import './testSetup.js';

process.env.JWT_SECRET = 'test_jwt_secret_offline_validation_key_12345';

import {
  generateToken,
  verifyToken,
  requireAuth
} from '../src/middleware/authMiddleware.js';

test('authMiddleware - generates and verifies valid JWT tokens', () => {
  const dummyUser = { id: 'user-001', email: 'admin@smarthome.io', role: 'admin' };
  const token = generateToken(dummyUser);

  assert.ok(typeof token === 'string', 'Token should be a string');
  assert.ok(token.length > 20, 'Token should be non-empty');

  const decoded = verifyToken(token);
  assert.equal(decoded.id, dummyUser.id);
  assert.equal(decoded.email, dummyUser.email);
  assert.equal(decoded.role, dummyUser.role);
});

test('authMiddleware - rejects invalid or tampered tokens', () => {
  assert.throws(() => {
    verifyToken('invalid.tampered.token');
  });
});

test('authMiddleware - requireAuth rejects requests missing authorization header', async () => {
  const req = { headers: {} };
  let statusResult = 0;
  let jsonResult = null;

  const res = {
    status(code) {
      statusResult = code;
      return this;
    },
    json(data) {
      jsonResult = data;
      return this;
    }
  };

  let nextCalled = false;
  await requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false, 'next() must NOT be called');
  assert.equal(statusResult, 401, 'Should return 401 Unauthorized');
  assert.equal(jsonResult.success, false);
});

