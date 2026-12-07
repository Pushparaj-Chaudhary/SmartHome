import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import {
  defaultUser,
  defaultDevices,
  defaultAppliances,
  defaultIRCommands,
  defaultSensorReadings,
  defaultAutomationRules
} from '../data/seedData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const getDataDir = () => process.env.STORAGE_DATA_DIR || process.env.DATA_DIR || path.resolve(__dirname, '../../data');
export const getStorageFile = () => process.env.STORAGE_FILE || path.join(getDataDir(), 'storage.json');

let inMemoryData = null;

const ensureDataDir = () => {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

const getInitialSeed = () => ({
  users: [defaultUser],
  devices: JSON.parse(JSON.stringify(defaultDevices)),
  appliances: JSON.parse(JSON.stringify(defaultAppliances)),
  irCommands: JSON.parse(JSON.stringify(defaultIRCommands)),
  sensorReadings: JSON.parse(JSON.stringify(defaultSensorReadings)),
  automationRules: JSON.parse(JSON.stringify(defaultAutomationRules))
});

export const loadStorage = () => {
  if (inMemoryData) return inMemoryData;

  ensureDataDir();
  const storageFile = getStorageFile();

  if (fs.existsSync(storageFile)) {
    try {
      const raw = fs.readFileSync(storageFile, 'utf8');
      inMemoryData = JSON.parse(raw);
      console.log(`[Storage] Loaded persistent state from ${storageFile}`);

      const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@smarthome.io').trim().toLowerCase();
      const adminUser = inMemoryData.users?.find((u) => u.email?.toLowerCase() === adminEmail);
      if (adminUser) {
        let dirty = false;
        if (!adminUser.name || adminUser.name === 'Alex Johnson') {
          adminUser.name = defaultUser.name;
          dirty = true;
        }
        // If INITIAL_ADMIN_PASSWORD is set in environment, ensure the initial admin account matches
        if (process.env.INITIAL_ADMIN_PASSWORD) {
          const isMatch = bcrypt.compareSync(process.env.INITIAL_ADMIN_PASSWORD, adminUser.passwordHash || '');
          if (!isMatch) {
            const salt = bcrypt.genSaltSync(10);
            adminUser.passwordHash = bcrypt.hashSync(process.env.INITIAL_ADMIN_PASSWORD, salt);
            dirty = true;
          }
        }
        if (dirty) saveStorage();
      }

      return inMemoryData;
    } catch (err) {
      console.warn(`[Storage] Error reading storage.json (${err.message}). Re-initializing with seed data.`);
    }
  }

  inMemoryData = getInitialSeed();
  saveStorage();
  console.log(`[Storage] Initialized new persistent state file at ${storageFile}`);
  return inMemoryData;
};

export const saveStorage = () => {
  if (!inMemoryData) return;
  try {
    ensureDataDir();
    const storageFile = getStorageFile();
    const tempFile = `${storageFile}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(inMemoryData, null, 2), 'utf8');
    try {
      fs.renameSync(tempFile, storageFile);
    } catch {
      // Fallback for Windows file-locking issues during atomic replace
      if (fs.existsSync(tempFile)) {
        fs.copyFileSync(tempFile, storageFile);
        try { fs.unlinkSync(tempFile); } catch (_) {}
      }
    }
  } catch (err) {
    console.error(`[Storage] Failed to save storage.json: ${err.message}`);
  }
};

export const _resetStorageForTesting = () => {
  inMemoryData = null;
  const customDir = process.env.STORAGE_DATA_DIR || process.env.DATA_DIR;
  if (customDir) {
    const file = path.join(customDir, 'storage.json');
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (_) {}
  }
};

export const getStorageData = () => {
  if (!inMemoryData) {
    return loadStorage();
  }
  return inMemoryData;
};

