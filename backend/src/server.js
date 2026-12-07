import 'dotenv/config';
import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..');

import { REQUIRED_ENV_VARS, validateRequiredEnv } from './utils/envValidator.js';

// Fail fast if required security or connectivity environment variables are missing
const { valid, missing: missingEnvVars } = validateRequiredEnv();

if (missingEnvVars.length > 0) {
  console.error('\n=============================================================');
  console.error('❌ FATAL STARTUP ERROR: Missing required environment variable(s):');
  missingEnvVars.forEach((v) => console.error(`   - ${v}`));
  console.error('\nPlease configure them in your .env file before starting the server.');
  console.error('See backend/.env.example for required configuration.');
  console.error('=============================================================\n');
  process.exit(1);
}

import app, { getCorsOriginChecker } from './app.js';
import { connectDB } from './config/db.js';
import { initSocket } from './sockets/socketHandler.js';
import { initMQTT } from './services/mqttService.js';
import { initEsp32LocalBridge } from './services/esp32LocalBridge.js';
import { startLocalMqttBroker } from './services/localMqttBroker.js';

const PORT = process.env.PORT || 5000;

// Resolve certificate path relative to backend root if not found in current working directory
const resolveCertPath = (configuredPath) => {
  if (!configuredPath) return null;
  if (path.isAbsolute(configuredPath)) return configuredPath;
  if (fs.existsSync(configuredPath)) return path.resolve(configuredPath);
  return path.resolve(BACKEND_ROOT, configuredPath);
};

// Determine whether to use HTTPS (if valid SSL certificates are provided)
let server;
const rawKeyPath = process.env.HTTPS_KEY;
const rawCertPath = process.env.HTTPS_CERT;
const sslKeyPath = resolveCertPath(rawKeyPath);
const sslCertPath = resolveCertPath(rawCertPath);

if (rawKeyPath || rawCertPath) {
  const keyExists = sslKeyPath && fs.existsSync(sslKeyPath);
  const certExists = sslCertPath && fs.existsSync(sslCertPath);

  if (!keyExists) {
    console.warn(`[Security] Warning: HTTPS_KEY file not found at: ${sslKeyPath || rawKeyPath}`);
  }
  if (!certExists) {
    console.warn(`[Security] Warning: HTTPS_CERT file not found at: ${sslCertPath || rawCertPath}`);
  }

  if (keyExists && certExists) {
    try {
      const httpsOptions = {
        key: fs.readFileSync(sslKeyPath),
        cert: fs.readFileSync(sslCertPath)
      };
      server = https.createServer(httpsOptions, app);
      console.log('[Security] HTTPS server enabled using local SSL certificate');
    } catch (sslErr) {
      console.warn(`[Security] Warning: Could not load SSL certificates (${sslErr.message}). Falling back to HTTP.`);
      server = http.createServer(app);
    }
  } else {
    console.warn('[Security] Falling back to HTTP due to missing SSL certificate files.');
    server = http.createServer(app);
  }
} else {
  server = http.createServer(app);
}

// Initialize Socket.IO with aligned CORS policies
const io = new Server(server, {
  cors: {
    origin: getCorsOriginChecker(),
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
  }
});

initSocket(io);

async function startServer() {
  await connectDB();
  await startLocalMqttBroker();
  initMQTT();
  initEsp32LocalBridge();

  const protocol = server instanceof https.Server ? 'https' : 'http';
  const wsProtocol = server instanceof https.Server ? 'wss' : 'ws';

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`🚀 Smart Home IoT Backend active on port ${PORT}`);
    console.log(`📡 Dashboard:       ${protocol}://192.168.137.1:${PORT}`);
    console.log(`📡 Dashboard / API: ${protocol}://0.0.0.0:${PORT}`);
    console.log(`📡 Health Check:    ${protocol}://localhost:${PORT}/api/health`);
    console.log(`🔌 WebSocket:       ${wsProtocol}://localhost:${PORT}`);
    console.log(`====================================================`);
  });
}

process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Server] Unhandled Rejection at:', promise, 'reason:', reason);
});

startServer().catch((err) => {
  console.error('[Server] Fatal error during startup:', err);
  process.exit(1);
});
