import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import authRoutes from './routes/authRoutes.js';
import applianceRoutes from './routes/applianceRoutes.js';
import deviceRoutes from './routes/deviceRoutes.js';
import irRoutes from './routes/irRoutes.js';
import automationRoutes from './routes/automationRoutes.js';
import sensorRoutes from './routes/sensorRoutes.js';
import voiceRoutes from './routes/voiceRoutes.js';
import { isMqttConnected } from './services/mqttService.js';
import { isDbConnected } from './config/db.js';
import { isEspOnline } from './services/devicePresence.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');

const app = express();

// Security headers (configure CSP to allow self-hosted scripts/fonts/styles offline)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false // Disabled for embedded dashboard serving across local LAN
  })
);

// CORS configuration supporting local LAN, hotspot, and development
export const getCorsOriginChecker = () => {
  const configured = (process.env.CLIENT_URL || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const defaults = [
    'http://localhost:3000',
    'http://localhost:5000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5000',
    'http://127.0.0.1:5173',
    'https://localhost:3000',
    'https://localhost:5000',
    'https://localhost:5173',
    'https://127.0.0.1:3000',
    'https://127.0.0.1:5000',
    'https://127.0.0.1:5173',
    'https://192.168.137.1:3000',
    'https://192.168.137.1:5000'
  ];

  const allowed = Array.from(new Set([...defaults, ...configured]));

  return (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowed.includes('*') || allowed.includes(origin)) return callback(null, true);
    // Allow any localhost, 127.0.0.1, or private LAN/hotspot IP (192.168.x.x / 10.x.x.x / 172.16-31.x.x) on any port
    if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }

    return callback(new Error(`CORS blocked for origin: ${origin}`));
  };
};

app.use(
  cors({
    origin: getCorsOriginChecker(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
  })
);

// Payload size limit to prevent Denial of Service
app.use(express.json({ limit: '1mb' }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(':method :url :status :res[content-length] - :response-time ms'));
}

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again later.' }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please wait 15 minutes.' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many auth attempts. Please wait 15 minutes.' }
});

app.use('/api', apiLimiter);
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/register', authLimiter);

// System health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    database: isDbConnected() ? 'mongodb' : 'json-storage',
    mqtt: isMqttConnected() ? 'connected' : 'offline/loopback',
    espOnline: isEspOnline()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/appliances', applianceRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/ir', irRoutes);
app.use('/api/automation', automationRoutes);
app.use('/api/automations', automationRoutes);
app.use('/api/sensors', sensorRoutes);
app.use('/api/voice', voiceRoutes);

// Single Unified Port: Serve built frontend SPA static assets if present
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));

  // SPA fallback for non-API client routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    const indexPath = path.join(FRONTEND_DIST, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      next();
    }
  });
}

// Global Error Handler
app.use((err, req, res, next) => {
  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({ success: false, message: 'CORS request rejected.' });
  }
  console.error('[Server Error]', err);
  const isDev = process.env.NODE_ENV !== 'production';
  res.status(500).json({
    success: false,
    message: isDev ? (err.message || 'Internal Server Error') : 'Internal Server Error'
  });
});

export default app;
