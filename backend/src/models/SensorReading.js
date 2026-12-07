import mongoose from 'mongoose';
import crypto from 'crypto';

const sensorReadingSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => `reading-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
    },
    applianceId: { type: String, required: true },
    sensorType: { type: String, required: true },
    readingValue: { type: Number, required: true },
    unit: { type: String, default: '°C' },
    zone: { type: String },
    timestamp: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

export const SensorReadingModel =
  mongoose.models.SensorReading || mongoose.model('SensorReading', sensorReadingSchema);
export default SensorReadingModel;
