import 'dotenv/config';
import mongoose from 'mongoose';

async function fix() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smarthome';
  await mongoose.connect(mongoUri);
  const coll = mongoose.connection.collection('appliances');

  await coll.updateOne(
    { id: 'washer-001' },
    {
      $set: {
        deviceId: 'esp32-node-01',
        'topicConfig.commandTopic': 'smarthome/esp32-node-01/washing-machine/washer-001/command',
        'topicConfig.stateTopic': 'smarthome/esp32-node-01/washing-machine/washer-001/state',
        'reportedState.power': false,
        'reportedState.status': 'idle',
        'reportedState.cycleStage': 'Ready',
        'reportedState.progress': 0,
        'desiredState.power': false,
        'desiredState.status': 'idle'
      }
    }
  );
  console.log('[Fix] Washer updated successfully in MongoDB');

  await coll.updateOne(
    { id: 'tv-001' },
    {
      $set: {
        deviceId: 'esp32-node-01',
        'topicConfig.commandTopic': 'smarthome/esp32-node-01/tv/tv-001/command',
        'topicConfig.stateTopic': 'smarthome/esp32-node-01/tv/tv-001/state',
        'features.sourceList': ['HDMI 1', 'HDMI 2', 'Netflix', 'YouTube'],
        'reportedState.source': 'HDMI 1',
        'desiredState.source': 'HDMI 1'
      }
    }
  );
  console.log('[Fix] TV updated successfully in MongoDB');

  const irColl = mongoose.connection.collection('ircommands');
  await irColl.updateOne(
    { id: 'ir-ac-pwr' },
    {
      $set: {
        protocol: 'DAIKIN176',
        bits: 176,
        data: '0x111E00041817DA11',
        rawTimings: [
          5232, 2086, 434, 1722, 430, 684, 404, 680, 404, 682,
          402, 1720, 432, 682, 404, 680, 406, 682, 404, 680,
          408, 1718, 432, 682, 404, 1722, 432, 1722, 434, 680,
          406, 1720, 434, 1720, 434, 1720, 434, 1720, 436, 1720,
          434, 678, 404, 1720, 434, 682, 404, 680, 406, 680,
          404, 682, 402, 682, 402, 684, 402, 1724, 430, 1722,
          430, 682, 402, 684, 402, 684, 402, 682, 402, 684,
          400, 1726, 428, 662, 424, 660, 424, 658, 424, 660,
          424, 662, 422, 664, 422, 664, 420, 664, 424, 662,
          422, 664, 420, 664, 420, 666, 394, 692, 392, 692,
          396, 1758, 392, 1760, 394, 1760, 396, 1760, 392, 692,
          394, 692, 394, 690, 394, 29796, 5198, 2126, 394, 1762,
          390, 694, 390, 694, 392, 692, 394, 1760, 394, 692,
          392, 694, 392, 694, 392, 692, 392, 1764, 392, 692,
          392, 1762, 392, 1764, 390, 694, 392, 1764, 392, 1760,
          392, 1764, 392, 1762, 392, 1762, 390, 694, 392, 1762,
          392, 694, 390, 698, 390, 694, 390, 696, 390, 694,
          390, 694, 390, 1764, 390, 1764, 390, 696, 390, 694,
          392, 694, 390, 696, 390, 692, 392, 694, 392, 694,
          392, 692, 392, 694, 392, 694, 392, 694, 390, 1764,
          390, 1762, 392, 696, 388, 694, 392, 1762, 392, 694,
          390, 1764, 388, 698, 390, 694, 386, 700, 386, 698
        ],
        isLearned: true,
        lastTested: new Date().toISOString()
      }
    },
    { upsert: true }
  );
  console.log('[Fix] AC Power IR Command updated with DAIKIN176 in MongoDB');

  await mongoose.disconnect();
  process.exit(0);
}

fix().catch(err => {
  console.error(err);
  process.exit(1);
});
