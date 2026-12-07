import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

import UserModel from '../src/models/User.js';
import ApplianceModel from '../src/models/Appliance.js';
import DeviceModel from '../src/models/Device.js';
import IRCommandModel from '../src/models/IRCommand.js';
import AutomationRuleModel from '../src/models/AutomationRule.js';
import SensorReadingModel from '../src/models/SensorReading.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const storagePath = path.resolve(__dirname, '../data/storage.json');

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smarthome';

async function migrate() {
  const safeUri = mongoUri.replace(/\/\/([^:@/]+):([^@]+)@/, '//$1:****@');
  console.log(`[Migration] Connecting to MongoDB at: ${safeUri}...`);
  await mongoose.connect(mongoUri);
  console.log('[Migration] Connected successfully.');

  if (!fs.existsSync(storagePath)) {
    console.error(`[Migration] storage.json not found at ${storagePath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(storagePath, 'utf8');
  const data = JSON.parse(raw);

  const inspectCollection = (name, items = []) => {
    const total = items.length;
    const seen = new Set();
    const duplicates = [];

    for (const item of items) {
      const id = item?.id || item?._id;
      if (id) {
        if (seen.has(id)) {
          duplicates.push(id);
        } else {
          seen.add(id);
        }
      }
    }

    const unique = seen.size;
    console.log(`[Migration] ${name}: ${total} record(s) read, ${unique} unique id(s).`);
    if (duplicates.length > 0) {
      const uniqueDupes = [...new Set(duplicates)];
      console.warn(`[Migration] ⚠️ WARNING: ${name} contains ${duplicates.length} duplicate record(s) across ${uniqueDupes.length} unique id(s): [${uniqueDupes.join(', ')}]`);
    }
    return { total, unique, duplicates };
  };

  // 1. Users
  const users = data.users || [];
  inspectCollection('Users', users);
  if (Array.isArray(users) && users.length > 0) {
    console.log(`[Migration] Migrating ${users.length} users...`);
    for (const u of users) {
      await UserModel.findOneAndUpdate(
        { id: u.id },
        { $set: u },
        { upsert: true, new: true }
      );
    }
  }

  // 2. Devices
  const devices = data.devices || [];
  inspectCollection('Devices', devices);
  if (Array.isArray(devices) && devices.length > 0) {
    console.log(`[Migration] Migrating ${devices.length} devices...`);
    for (const d of devices) {
      await DeviceModel.findOneAndUpdate(
        { id: d.id },
        { $set: d },
        { upsert: true, new: true }
      );
    }
  }

  // 3. Appliances
  const appliances = data.appliances || [];
  inspectCollection('Appliances', appliances);
  if (Array.isArray(appliances) && appliances.length > 0) {
    console.log(`[Migration] Migrating ${appliances.length} appliances...`);
    for (const a of appliances) {
      await ApplianceModel.findOneAndUpdate(
        { id: a.id },
        { $set: a },
        { upsert: true, new: true }
      );
    }
  }

  // 4. IR Commands
  const irCmds = data.irCommands || data.ircommands || [];
  inspectCollection('IR Commands', irCmds);
  if (Array.isArray(irCmds) && irCmds.length > 0) {
    console.log(`[Migration] Migrating ${irCmds.length} IR commands...`);
    for (const ir of irCmds) {
      await IRCommandModel.findOneAndUpdate(
        { id: ir.id },
        { $set: ir },
        { upsert: true, new: true }
      );
    }
  }

  // 5. Automation Rules
  const autoRules = data.automationRules || data.automationrules || [];
  inspectCollection('Automation Rules', autoRules);
  if (Array.isArray(autoRules) && autoRules.length > 0) {
    console.log(`[Migration] Migrating ${autoRules.length} automation rules...`);
    for (const ar of autoRules) {
      await AutomationRuleModel.findOneAndUpdate(
        { id: ar.id },
        { $set: ar },
        { upsert: true, new: true }
      );
    }
  }

  // 6. Sensor Readings
  const sensorReadings = data.sensorReadings || data.sensorreadings || [];
  inspectCollection('Sensor Readings', sensorReadings);
  if (Array.isArray(sensorReadings) && sensorReadings.length > 0) {
    console.log(`[Migration] Migrating ${sensorReadings.length} sensor readings...`);
    for (const sr of sensorReadings) {
      if (sr.id) {
        await SensorReadingModel.findOneAndUpdate(
          { id: sr.id },
          { $set: sr },
          { upsert: true, new: true }
        );
      }
    }
  }

  console.log('[Migration] Verification:');
  console.log('  Users in MongoDB:', await UserModel.countDocuments());
  console.log('  Devices in MongoDB:', await DeviceModel.countDocuments());
  console.log('  Appliances in MongoDB:', await ApplianceModel.countDocuments());
  console.log('  IR Commands in MongoDB:', await IRCommandModel.countDocuments());
  console.log('  Automation Rules in MongoDB:', await AutomationRuleModel.countDocuments());
  console.log('  Sensor Readings in MongoDB:', await SensorReadingModel.countDocuments());

  await mongoose.disconnect();
  console.log('[Migration] Done!');
}

migrate().catch((err) => {
  console.error('[Migration] Failed:', err);
  process.exit(1);
});
