import mongoose from 'mongoose';

const applianceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, default: 'user-001' },
    name: { type: String, required: true },
    type: {
      type: String,
      required: true,
      enum: ['light', 'fan', 'ac', 'refrigerator', 'washing_machine', 'tv', 'custom']
    },
    room: { type: String, required: true },
    deviceId: { type: String, required: true },
    features: { type: mongoose.Schema.Types.Mixed, default: {} },
    reportedState: { type: mongoose.Schema.Types.Mixed, default: {} },
    desiredState: { type: mongoose.Schema.Types.Mixed, default: {} },
    topicConfig: {
      commandTopic: { type: String },
      stateTopic: { type: String }
    },
    energyRating: { type: Number, default: 40 }
  },
  { timestamps: true }
);

export const ApplianceModel = mongoose.models.Appliance || mongoose.model('Appliance', applianceSchema);
export default ApplianceModel;
