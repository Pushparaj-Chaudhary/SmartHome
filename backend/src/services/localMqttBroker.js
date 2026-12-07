import { Aedes } from 'aedes';
import net from 'net';
import crypto from 'crypto';
import mqtt from 'mqtt';

let aedesInstance = null;
let brokerServer = null;

const safeTimingCompare = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const getDeviceCredentials = () => {
  const raw = process.env.MQTT_DEVICES || '';
  const creds = new Map();
  raw.split(',').forEach((entry) => {
    const idx = entry.indexOf(':');
    if (idx > 0) {
      const devId = entry.slice(0, idx).trim();
      const secret = entry.slice(idx + 1).trim();
      if (devId && secret) creds.set(devId, secret);
    }
  });
  return creds;
};

export const startLocalMqttBroker = async (port = 1883) => {
  return new Promise(async (resolve) => {
    try {
      aedesInstance = new Aedes();

      // Configure authentication & authorization
      aedesInstance.authenticate = function (client, username, password, callback) {
        const user = username ? String(username).trim() : '';
        const pass = password ? password.toString() : '';

        const backendUser = (process.env.MQTT_BACKEND_USER || '').trim();
        const backendPass = (process.env.MQTT_BACKEND_PASS || '').trim();

        if (safeTimingCompare(user, backendUser) && safeTimingCompare(pass, backendPass)) {
          client.auth = { isBackend: true };
          return callback(null, true);
        }

        const devices = getDeviceCredentials();
        if (devices.has(user) && safeTimingCompare(pass, devices.get(user))) {
          client.auth = { isBackend: false, deviceId: user };
          return callback(null, true);
        }

        const err = new Error('MQTT authentication failed: invalid credentials');
        err.returnCode = 4;
        return callback(err, false);
      };

      aedesInstance.authorizePublish = function (client, packet, callback) {
        if (!client || !client.auth) {
          return callback(new Error('Unauthorized publish: client not authenticated'));
        }

        if (client.auth.isBackend) {
          return callback(null);
        }

        const devId = client.auth.deviceId;
        const devPrefix = `smarthome/${devId}/`;
        if (packet.topic.startsWith(devPrefix) || packet.topic === `smarthome/${devId}`) {
          return callback(null);
        }

        return callback(new Error(`Unauthorized publish: topic ${packet.topic} not allowed for device ${devId}`));
      };

      aedesInstance.authorizeSubscribe = function (client, sub, callback) {
        if (!client || !client.auth) {
          return callback(null, null);
        }

        if (client.auth.isBackend) {
          return callback(null, sub);
        }

        const devId = client.auth.deviceId;
        const devPrefix = `smarthome/${devId}/`;
        const devWildcard = `smarthome/${devId}/#`;
        if (sub.topic === devWildcard || sub.topic.startsWith(devPrefix) || sub.topic === `smarthome/${devId}`) {
          return callback(null, sub);
        }

        return callback(null, null);
      };

      // Aedes 1.x requires awaiting listen() before clients can be accepted
      await aedesInstance.listen();

      brokerServer = net.createServer(aedesInstance.handle);

      brokerServer.once('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.log(`[Local MQTT Broker] Port ${port} is already in use. Reusing existing broker.`);
          runBrokerSelfCheck(port).then((ok) => resolve(ok));
        } else {
          console.warn(`[Local MQTT Broker] Server notice: ${err.message}`);
          resolve(false);
        }
      });

      brokerServer.listen(port, '0.0.0.0', async () => {
        console.log(`====================================================`);
        console.log(`📡 Local Embedded MQTT Broker active on port ${port}`);
        console.log(`   Accepting connections from localhost, LAN & Hotspot`);
        console.log(`====================================================`);

        aedesInstance.on('client', (client) => {
          console.log(`[Local MQTT Broker] Client connected: ${client ? client.id : 'unknown'}`);
        });

        aedesInstance.on('clientDisconnect', (client) => {
          console.log(`[Local MQTT Broker] Client disconnected: ${client ? client.id : 'unknown'}`);
        });

        const selfCheckOk = await runBrokerSelfCheck(port);
        resolve(selfCheckOk);
      });
    } catch (err) {
      console.warn(`[Local MQTT Broker] Could not initialize: ${err.message}`);
      resolve(false);
    }
  });
};

const runBrokerSelfCheck = (port) => {
  return new Promise((resolve) => {
    const testClientId = `aedes-selfcheck-${crypto.randomBytes(3).toString('hex')}`;
    const backendUser = (process.env.MQTT_BACKEND_USER || '').trim();
    const backendPass = (process.env.MQTT_BACKEND_PASS || '').trim();
    const client = mqtt.connect(`mqtt://127.0.0.1:${port}`, {
      clientId: testClientId,
      username: backendUser,
      password: backendPass,
      connectTimeout: 3000,
      clean: true
    });

    const timer = setTimeout(() => {
      console.error(`[Local MQTT Broker Self-Check] FAILED: Connection timed out on port ${port}`);
      try { client.end(true); } catch (_) {}
      resolve(false);
    }, 3000);

    client.once('connect', () => {
      clearTimeout(timer);
      console.log(`[Local MQTT Broker Self-Check] SUCCESS: Loopback client verified on port ${port}`);
      client.end(true, () => resolve(true));
    });

    client.once('error', (err) => {
      clearTimeout(timer);
      console.error(`[Local MQTT Broker Self-Check] FAILED: ${err.message}`);
      resolve(false);
    });
  });
};

export const getAedesBroker = () => aedesInstance;

export const stopLocalMqttBroker = () => {
  return new Promise((resolve) => {
    if (brokerServer) {
      brokerServer.close(() => {
        if (aedesInstance) {
          aedesInstance.close(() => resolve());
        } else {
          resolve();
        }
      });
    } else {
      resolve();
    }
  });
};
