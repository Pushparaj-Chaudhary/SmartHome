import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { loadStorage, getStorageData } from '../services/jsonStorage.js';
import UserModel from '../models/User.js';
import { defaultUser } from '../data/seedData.js';

let isMongoConnected = false;

// Storage engine reference (backed by persistent JSON storage)
export const inMemoryDB = new Proxy({}, {
  get(target, prop) {
    const data = getStorageData();
    return data[prop];
  },
  set(target, prop, value) {
    const data = getStorageData();
    data[prop] = value;
    return true;
  }
});

const ensureAdminUserInMongo = async () => {
  try {
    const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@smarthome.io').trim().toLowerCase();
    const existing = await UserModel.findOne({ email: adminEmail });
    if (!existing) {
      await UserModel.create(defaultUser);
      console.log(`[DB] Seeded initial admin account (${defaultUser.email}) into MongoDB.`);
    } else if (process.env.INITIAL_ADMIN_PASSWORD) {
      const isMatch = bcrypt.compareSync(process.env.INITIAL_ADMIN_PASSWORD, existing.passwordHash || '');
      if (!isMatch) {
        const salt = bcrypt.genSaltSync(10);
        existing.passwordHash = bcrypt.hashSync(process.env.INITIAL_ADMIN_PASSWORD, salt);
        await existing.save();
        console.log(`[DB] Synchronized initial admin password in MongoDB with INITIAL_ADMIN_PASSWORD.`);
      }
    }
  } catch (err) {
    console.warn(`[DB] Notice checking initial admin user in MongoDB: ${err.message}`);
  }
};

mongoose.set('strictQuery', false);
mongoose.set('bufferCommands', false);

export const connectDB = async () => {
  const mongoUri = process.env.MONGODB_URI;
  const isOffline = process.env.OFFLINE_MODE === 'true';

  // When OFFLINE_MODE=true or MONGODB_URI is empty, use the local JSON store only and never attempt a MongoDB connection
  if (isOffline || !mongoUri || mongoUri.trim() === '') {
    isMongoConnected = false;
    console.log('[DB] Offline Mode: Using built-in Zero-Install JSON Persistent Engine (backend/data/storage.json).');
    loadStorage();
    return;
  }

  // Attempt MongoDB connection (local or cloud)
  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 2500,
      connectTimeoutMS: 2500
    });
    isMongoConnected = true;
    const sanitizedUri = mongoUri.replace(/:([^:@]{4,})@/, ':****@');
    console.log(`[DB] Connected to MongoDB at: ${sanitizedUri}`);
    await ensureAdminUserInMongo();
    return;
  } catch (err) {
    isMongoConnected = false;
    console.warn(`[DB] MongoDB connection failed (${err.message}). Falling back to JSON Persistent Engine.`);
    loadStorage();
  }
};

export const isDbConnected = () => isMongoConnected;

export const _setIsMongoConnectedForTesting = (connected) => {
  isMongoConnected = Boolean(connected);
};
