import crypto from 'crypto';
import { isDbConnected, inMemoryDB } from '../config/db.js';
import { saveStorage } from '../services/jsonStorage.js';
import { recordPowerTransition } from '../services/energyService.js';
import ApplianceModel from './Appliance.js';
import DeviceModel from './Device.js';
import IRCommandModel from './IRCommand.js';
import UserModel from './User.js';
import SensorReadingModel from './SensorReading.js';
import AutomationRuleModel from './AutomationRule.js';

// Retry queue for persistence operations that failed while the DB was down
const pendingWrites = [];

export const queuePendingWrite = (type, operation, data) => {
  pendingWrites.push({ type, operation, data, queuedAt: Date.now() });
  if (pendingWrites.length > 500) {
    pendingWrites.shift(); // Bound memory to prevent leaks
  }
};

export const getPendingWritesCount = () => pendingWrites.length;

export const retryPendingWrites = async () => {
  if (!isDbConnected() || pendingWrites.length === 0) return 0;
  const toProcess = pendingWrites.splice(0, pendingWrites.length);
  let processed = 0;
  for (const item of toProcess) {
    try {
      if (item.type === 'appliance' && item.operation === 'update') {
        await ApplianceModel.findOneAndUpdate({ id: item.data.id }, { $set: item.data.updates }, { new: true });
      } else if (item.type === 'device' && item.operation === 'update') {
        await DeviceModel.findOneAndUpdate({ id: item.data.id }, { $set: item.data.updates }, { new: true });
      } else if (item.type === 'sensor' && item.operation === 'create') {
        await new SensorReadingModel(item.data).save();
      } else if (item.type === 'user' && item.operation === 'update') {
        await UserModel.findOneAndUpdate({ id: item.data.id }, { $set: item.data.updates }, { new: true });
      }
      processed++;
    } catch (err) {
      console.warn(`[Repo Retry] Failed to retry write (${err.message}), re-queuing.`);
      pendingWrites.push(item);
    }
  }
  return processed;
};

export const _clearPendingWritesForTesting = () => {
  pendingWrites.length = 0;
};

export const ApplianceRepo = {
  async find(filter = {}) {
    if (isDbConnected()) {
      try {
        return await ApplianceModel.find(filter).lean();
      } catch (err) {
        console.warn(`[Repo] ApplianceRepo.find DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.appliances.filter((item) => {
      for (const key in filter) {
        if (item[key] !== filter[key]) return false;
      }
      return true;
    });
  },

  async findById(id) {
    if (isDbConnected()) {
      try {
        const doc = await ApplianceModel.findOne({ id }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] ApplianceRepo.findById DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.appliances.find((a) => a.id === id) || null;
  },

  async create(data) {
    inMemoryDB.appliances.push(data);
    saveStorage();

    if (isDbConnected()) {
      try {
        const doc = new ApplianceModel(data);
        return (await doc.save()).toObject();
      } catch (err) {
        console.warn(`[Repo] ApplianceRepo.create DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('appliance', 'create', data);
      }
    }
    return data;
  },

  async update(id, updates) {
    // Check power transitions for energy consumption accounting
    if (updates.reportedState && updates.reportedState.power !== undefined) {
      const currentApp = inMemoryDB.appliances.find((a) => a.id === id);
      const prevPower = currentApp?.reportedState?.power;
      if (prevPower === undefined || Boolean(prevPower) !== Boolean(updates.reportedState.power)) {
        recordPowerTransition({
          applianceId: id,
          power: updates.reportedState.power,
          energyRating: currentApp?.energyRating || updates.energyRating || 40,
          timestamp: updates.reportedState.lastUpdated || new Date().toISOString()
        });
      }
    }

    // Always update in-memory / persistent JSON store first
    let updatedInMemory = null;
    const idx = inMemoryDB.appliances.findIndex((a) => a.id === id);
    if (idx !== -1) {
      inMemoryDB.appliances[idx] = {
        ...inMemoryDB.appliances[idx],
        ...updates,
        reportedState: {
          ...inMemoryDB.appliances[idx].reportedState,
          ...(updates.reportedState || {})
        },
        desiredState: {
          ...inMemoryDB.appliances[idx].desiredState,
          ...(updates.desiredState || {})
        }
      };
      saveStorage();
      updatedInMemory = inMemoryDB.appliances[idx];
    }

    if (isDbConnected()) {
      try {
        const doc = await ApplianceModel.findOneAndUpdate({ id }, { $set: updates }, { new: true }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] ApplianceRepo.update DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('appliance', 'update', { id, updates });
      }
    }

    return updatedInMemory;
  },

  async delete(id) {
    const idx = inMemoryDB.appliances.findIndex((a) => a.id === id);
    let deletedCount = 0;
    if (idx !== -1) {
      inMemoryDB.appliances.splice(idx, 1);
      saveStorage();
      deletedCount = 1;
    }

    if (isDbConnected()) {
      try {
        await ApplianceModel.deleteOne({ id });
      } catch (err) {
        console.warn(`[Repo] ApplianceRepo.delete DB error (${err.message}).`);
      }
    }

    return { deletedCount };
  }
};

export const DeviceRepo = {
  async find() {
    if (isDbConnected()) {
      try {
        return await DeviceModel.find().lean();
      } catch (err) {
        console.warn(`[Repo] DeviceRepo.find DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.devices;
  },

  async findById(id) {
    if (isDbConnected()) {
      try {
        const doc = await DeviceModel.findOne({ id }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] DeviceRepo.findById DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.devices.find((d) => d.id === id || d.espIdentifier === id) || null;
  },

  async updateStatus(id, status) {
    const lastSeen = new Date().toISOString();
    let updatedDev = null;

    const dev = inMemoryDB.devices.find((d) => d.id === id || d.espIdentifier === id);
    if (dev) {
      dev.connectionStatus = status;
      dev.lastSeen = lastSeen;
      saveStorage();
      updatedDev = dev;
    }

    if (isDbConnected()) {
      try {
        const doc = await DeviceModel.findOneAndUpdate(
          { id },
          { $set: { connectionStatus: status, lastSeen } },
          { new: true }
        ).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] DeviceRepo.updateStatus DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('device', 'update', { id, updates: { connectionStatus: status, lastSeen } });
      }
    }

    return updatedDev;
  },

  async update(id, updates) {
    const lastSeen = new Date().toISOString();
    let updatedDev = null;

    const dev = inMemoryDB.devices.find((d) => d.id === id || d.espIdentifier === id);
    if (dev) {
      Object.assign(dev, updates, { lastSeen });
      saveStorage();
      updatedDev = dev;
    }

    if (isDbConnected()) {
      try {
        const doc = await DeviceModel.findOneAndUpdate(
          { id },
          { $set: { ...updates, lastSeen } },
          { new: true }
        ).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] DeviceRepo.update DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('device', 'update', { id, updates: { ...updates, lastSeen } });
      }
    }

    return updatedDev;
  },

  async create(data) {
    inMemoryDB.devices.push(data);
    saveStorage();

    if (isDbConnected()) {
      try {
        const doc = new DeviceModel(data);
        return (await doc.save()).toObject();
      } catch (err) {
        console.warn(`[Repo] DeviceRepo.create DB error (${err.message}).`);
      }
    }

    return data;
  }
};

export const IRRepo = {
  async find(filter = {}) {
    if (isDbConnected()) {
      try {
        return await IRCommandModel.find(filter).lean();
      } catch (err) {
        console.warn(`[Repo] IRRepo.find DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.irCommands.filter((c) => {
      for (const key in filter) {
        if (c[key] !== filter[key]) return false;
      }
      return true;
    });
  },

  async findByAppliance(applianceId, filter = {}) {
    if (isDbConnected()) {
      try {
        return await IRCommandModel.find({ applianceId, ...filter }).lean();
      } catch (err) {
        console.warn(`[Repo] IRRepo.findByAppliance DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.irCommands.filter((c) => {
      if (c.applianceId !== applianceId) return false;
      for (const key in filter) {
        if (c[key] !== filter[key]) return false;
      }
      return true;
    });
  },

  async findById(id) {
    if (isDbConnected()) {
      try {
        const doc = await IRCommandModel.findOne({ id }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] IRRepo.findById DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.irCommands.find((c) => c.id === id) || null;
  },

  async save(data) {
    const idx = inMemoryDB.irCommands.findIndex((c) => c.id === data.id);
    let savedItem = data;
    if (idx !== -1) {
      inMemoryDB.irCommands[idx] = { ...inMemoryDB.irCommands[idx], ...data };
      savedItem = inMemoryDB.irCommands[idx];
    } else {
      inMemoryDB.irCommands.push(data);
    }
    saveStorage();

    if (isDbConnected()) {
      try {
        const doc = await IRCommandModel.findOneAndUpdate({ id: data.id }, data, { upsert: true, new: true }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] IRRepo.save DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('ir', 'save', data);
      }
    }

    return savedItem;
  },

  async delete(id) {
    const idx = inMemoryDB.irCommands.findIndex((c) => c.id === id);
    let deletedCount = 0;
    if (idx !== -1) {
      inMemoryDB.irCommands.splice(idx, 1);
      saveStorage();
      deletedCount = 1;
    }

    if (isDbConnected()) {
      try {
        await IRCommandModel.deleteOne({ id });
      } catch (err) {
        console.warn(`[Repo] IRRepo.delete DB error (${err.message}).`);
      }
    }

    return { deletedCount };
  }
};

export const SensorRepo = {
  async getHistory(applianceId, limit = 50) {
    if (isDbConnected()) {
      try {
        return await SensorReadingModel.find({ applianceId }).sort({ timestamp: -1 }).limit(limit).lean();
      } catch (err) {
        console.warn(`[Repo] SensorRepo.getHistory DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.sensorReadings
      .filter((r) => r.applianceId === applianceId)
      .slice(-limit);
  },

  async create(data) {
    return this.addReading(data);
  },

  async addReading(data) {
    if (!data) return null;

    // Validate temperature range: -40..80 °C and no NaN/undefined
    if (data.temperature !== undefined) {
      const t = Number(data.temperature);
      if (Number.isNaN(t) || t < -40 || t > 80) {
        return null;
      }
    }

    // Validate humidity range: 0..100 %
    if (data.humidity !== undefined) {
      const h = Number(data.humidity);
      if (Number.isNaN(h) || h < 0 || h > 100) {
        return null;
      }
    }

    // If readingValue is temperature sensor type, validate range
    if (data.sensorType === 'room_temperature' || data.sensorType === 'temperature') {
      const val = Number(data.readingValue !== undefined ? data.readingValue : data.temperature);
      if (Number.isNaN(val) || val < -40 || val > 80) {
        return null;
      }
    }

    const id = data.id || `reading-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const readingRecord = {
      ...data,
      id,
      timestamp: data.timestamp || new Date().toISOString()
    };

    inMemoryDB.sensorReadings.push(readingRecord);
    if (inMemoryDB.sensorReadings.length > 500) {
      inMemoryDB.sensorReadings.splice(0, inMemoryDB.sensorReadings.length - 500);
    }
    saveStorage();

    if (isDbConnected()) {
      try {
        const doc = new SensorReadingModel(readingRecord);
        return (await doc.save()).toObject();
      } catch (err) {
        console.warn(`[Repo] SensorRepo.addReading DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('sensor', 'create', readingRecord);
      }
    }

    return readingRecord;
  }
};

export const UserRepo = {
  async findByEmail(email) {
    if (isDbConnected()) {
      try {
        const doc = await UserModel.findOne({ email }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] UserRepo.findByEmail DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
  },

  async findById(id) {
    if (isDbConnected()) {
      try {
        const doc = await UserModel.findOne({ id }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] UserRepo.findById DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.users.find((u) => u.id === id) || null;
  },

  async isRevoked(id) {
    try {
      const user = await this.findById(id);
      if (user && (user.revoked === true || user.status === 'revoked')) {
        return true;
      }
      return false;
    } catch (err) {
      console.warn(`[Auth] Database error checking revocation for user ${id} (${err.message}), treating as not revoked.`);
      return false;
    }
  },

  async revokeUser(id) {
    return this.update(id, { revoked: true, status: 'revoked' });
  },

  async create(data) {
    inMemoryDB.users.push(data);
    saveStorage();

    if (isDbConnected()) {
      try {
        const doc = new UserModel(data);
        return (await doc.save()).toObject();
      } catch (err) {
        console.warn(`[Repo] UserRepo.create DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('user', 'create', data);
      }
    }

    return data;
  },

  async update(id, updates) {
    let updatedUser = null;
    const idx = inMemoryDB.users.findIndex((u) => u.id === id);
    if (idx !== -1) {
      inMemoryDB.users[idx] = { ...inMemoryDB.users[idx], ...updates };
      saveStorage();
      updatedUser = inMemoryDB.users[idx];
    }

    if (isDbConnected()) {
      try {
        const doc = await UserModel.findOneAndUpdate({ id }, { $set: updates }, { new: true }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] UserRepo.update DB error (${err.message}). Queued for retry.`);
        queuePendingWrite('user', 'update', { id, updates });
      }
    }

    return updatedUser;
  }
};

export const AutomationRepo = {
  async find(filter = {}) {
    if (isDbConnected()) {
      try {
        return await AutomationRuleModel.find(filter).lean();
      } catch (err) {
        console.warn(`[Repo] AutomationRepo.find DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.automationRules.filter((item) => {
      for (const key in filter) {
        if (item[key] !== filter[key]) return false;
      }
      return true;
    });
  },

  async findById(id) {
    if (isDbConnected()) {
      try {
        const doc = await AutomationRuleModel.findOne({ id }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] AutomationRepo.findById DB error (${err.message}). Falling back to local store.`);
      }
    }
    return inMemoryDB.automationRules.find((r) => r.id === id) || null;
  },

  async create(data) {
    inMemoryDB.automationRules.push(data);
    saveStorage();

    if (isDbConnected()) {
      try {
        const doc = new AutomationRuleModel(data);
        return (await doc.save()).toObject();
      } catch (err) {
        console.warn(`[Repo] AutomationRepo.create DB error (${err.message}).`);
      }
    }

    return data;
  },

  async update(id, updates) {
    let updatedRule = null;
    const idx = inMemoryDB.automationRules.findIndex((r) => r.id === id);
    if (idx !== -1) {
      inMemoryDB.automationRules[idx] = { ...inMemoryDB.automationRules[idx], ...updates };
      saveStorage();
      updatedRule = inMemoryDB.automationRules[idx];
    }

    if (isDbConnected()) {
      try {
        const doc = await AutomationRuleModel.findOneAndUpdate({ id }, { $set: updates }, { new: true }).lean();
        if (doc) return doc;
      } catch (err) {
        console.warn(`[Repo] AutomationRepo.update DB error (${err.message}).`);
      }
    }

    return updatedRule;
  },

  async delete(id) {
    const idx = inMemoryDB.automationRules.findIndex((r) => r.id === id);
    let deletedCount = 0;
    if (idx !== -1) {
      inMemoryDB.automationRules.splice(idx, 1);
      saveStorage();
      deletedCount = 1;
    }

    if (isDbConnected()) {
      try {
        await AutomationRuleModel.deleteOne({ id });
      } catch (err) {
        console.warn(`[Repo] AutomationRepo.delete DB error (${err.message}).`);
      }
    }

    return { deletedCount };
  }
};
