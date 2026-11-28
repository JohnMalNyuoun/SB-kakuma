import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface PlatformAdminProvisioningEvent {
  targetAccountId: Types.ObjectId;
  operator: string;
  approvalReference?: string;
  reason: string;
  occurredAt: Date;
}

const platformAdminProvisioningEventSchema =
  new Schema<PlatformAdminProvisioningEvent>(
    {
      targetAccountId: {
        type: Schema.Types.ObjectId,
        ref: "Account",
        required: true
      },
      operator: {
        type: String,
        required: true,
        trim: true,
        minlength: 1,
        maxlength: 200
      },
      approvalReference: {
        type: String,
        trim: true,
        minlength: 3,
        maxlength: 100,
        match: /^[A-Za-z0-9][A-Za-z0-9._/-]{2,99}$/
      },
      reason: {
        type: String,
        required: true,
        trim: true,
        minlength: 5,
        maxlength: 1000
      },
      occurredAt: {
        type: Date,
        required: true
      }
    },
    {
      collection: "platform_admin_provisioning_events",
      strict: "throw",
      versionKey: false
    }
  );

platformAdminProvisioningEventSchema.index(
  { occurredAt: -1, _id: -1 },
  { name: "idx_platform_admin_provisioning_events_time" }
);

const existingProvisioningEventModel =
  mongoose.models.PlatformAdminProvisioningEvent;

export const PlatformAdminProvisioningEventModel: Model<PlatformAdminProvisioningEvent> =
  existingProvisioningEventModel
    ? (existingProvisioningEventModel as Model<PlatformAdminProvisioningEvent>)
    : mongoose.model<PlatformAdminProvisioningEvent>(
        "PlatformAdminProvisioningEvent",
        platformAdminProvisioningEventSchema
      );
