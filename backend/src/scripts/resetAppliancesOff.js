import 'dotenv/config';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';

async function resetAllToOff() {
  // 1. Update storage.json
  const storagePath = path.resolve('backend/data/storage.json');
  if (fs.existsSync(storagePath)) {
    const data = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
    if (Array.isArray(data.appliances)) {
      data.appliances.forEach(a => {
        if (a.reportedState) a.reportedState.power = false;
        if (a.desiredState) a.desiredState.power = false;
        if (a.reportedState && a.reportedState.compressorActive !== undefined) a.reportedState.compressorActive = false;
      });
    }
    if (Array.isArray(data.automationRules)) {
      data.automationRules.forEach(r => {
        if (r.id === 'auto-002') r.isEnabled = false;
      });
    }
    fs.writeFileSync(storagePath, JSON.stringify(data, null, 2), 'utf8');
    console.log('[Storage] Updated storage.json: appliances power=false, auto-002 isEnabled=false');
  }

  // 2. Update MongoDB
  const mongoUri = process.env.MONGODB_URI;
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri);
      const coll = mongoose.connection.collection('appliances');
      const res = await coll.updateMany({}, {
        $set: {
          'reportedState.power': false,
          'desiredState.power': false,
          'reportedState.compressorActive': false
        }
      });
      console.log('[MongoDB] Updated appliances collection, matched:', res.matchedCount, 'modified:', res.modifiedCount);

      const autoColl = mongoose.connection.collection('automationrules');
      await autoColl.updateMany({ id: 'auto-002' }, { $set: { isEnabled: false } });
      console.log('[MongoDB] Set auto-002 isEnabled: false');

      const all = await coll.find({}).toArray();
      all.forEach(a => console.log(' ->', a.id, '|', a.name, '| power:', a.reportedState?.power));
      await mongoose.disconnect();
    } catch (err) {
      console.error('[MongoDB Error]', err.message);
    }
  }
}

resetAllToOff();
