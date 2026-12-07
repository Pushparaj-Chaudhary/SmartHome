import mongoose from 'mongoose';

const automationRuleSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, default: 'user-001' },
    name: { type: String, required: true },
    description: { type: String },
    triggerType: { type: String, enum: ['time', 'sensor', 'appliance_state'], required: true },
    triggerConfig: { type: mongoose.Schema.Types.Mixed, required: true },
    actions: [
      {
        applianceId: { type: String, required: true },
        action: { type: String, default: 'set' },
        payload: { type: mongoose.Schema.Types.Mixed, required: true }
      }
    ],
    isEnabled: { type: Boolean, default: true },
    lastTriggered: { type: Date }
  },
  { timestamps: true }
);

export const AutomationRuleModel =
  mongoose.models.AutomationRule || mongoose.model('AutomationRule', automationRuleSchema);
export default AutomationRuleModel;
