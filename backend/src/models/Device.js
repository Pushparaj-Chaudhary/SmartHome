import mongoose from 'mongoose';

const deviceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    espIdentifier: { type: String, required: true, unique: true },
    mqttClientId: { type: String, required: true },
    ipAddress: { type: String, default: '192.168.1.100' },
    connectionStatus: {
      type: String,
      enum: ['online', 'offline', 'connecting'],
      default: 'online'
    },
    firmwareVersion: { type: String, default: 'v1.0.0' },
    lastSeen: { type: Date, default: Date.now },
    assignedRoom: { type: String, default: 'Living Room' },
    capabilities: [{ type: String }]
  },
  { timestamps: true }
);

export const DeviceModel = mongoose.models.Device || mongoose.model('Device', deviceSchema);
export default DeviceModel;
