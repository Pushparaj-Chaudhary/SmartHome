import mongoose from 'mongoose';

const irCommandSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, default: 'user-001' },
    applianceId: { type: String, required: true },
    buttonName: { type: String, required: true },
    buttonType: { type: String, required: true },
    protocol: { type: String, default: 'NEC' },
    bits: { type: Number, default: 32 },
    data: { type: String, required: true }, // Hex or decimal representation
    acState: { type: String }, // Decoded state hex string for multi-byte AC frames
    stateBytes: { type: Number }, // Number of decoded state bytes
    rawTimings: [{ type: Number }], // Array of timing ticks for complex AC state frames
    powerOn: {
      protocol: { type: String },
      bits: { type: Number },
      data: { type: String },
      acState: { type: String },
      stateBytes: { type: Number },
      rawTimings: [{ type: Number }]
    },
    powerOff: {
      protocol: { type: String },
      bits: { type: Number },
      data: { type: String },
      acState: { type: String },
      stateBytes: { type: Number },
      rawTimings: [{ type: Number }]
    },
    isLearned: { type: Boolean, default: false },
    lastTested: { type: Date }
  },
  { timestamps: true }
);

export const IRCommandModel = mongoose.models.IRCommand || mongoose.model('IRCommand', irCommandSchema);
export default IRCommandModel;
