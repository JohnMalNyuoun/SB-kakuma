import mongoose, { Schema, type Model, type Types } from "mongoose";

export const ADMIN_AUDIT_TARGET_TYPES = [
  "account",
  "application",
  "course",
  "institution",
  "membership",
  "platform_settings"
] as const;

export interface AdminAuditEvent {
  actorAccountId?: Types.ObjectId;
  actorLabel?: string;
  action: string;
  targetType: (typeof ADMIN_AUDIT_TARGET_TYPES)[number];
  targetId: string;
  occurredAt: Date;
  reason?: string;
}

export const adminAuditEventSchema = new Schema<AdminAuditEvent>(
  {
    actorAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account"
    },
    actorLabel: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 200
    },
    action: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 100,
      match: /^[a-z][a-z0-9._-]+$/
    },
    targetType: {
      type: String,
      enum: ADMIN_AUDIT_TARGET_TYPES,
      required: true
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100
    },
    occurredAt: {
      type: Date,
      required: true
    },
    reason: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 1000
    }
  },
  {
    collection: "admin_audit_events",
    strict: "throw",
    versionKey: false
  }
);

adminAuditEventSchema.pre("validate", function validateActor() {
  if (!this.actorAccountId && !this.actorLabel?.trim()) {
    this.invalidate(
      "actorAccountId",
      "Audit events require an actor account or operator label."
    );
  }
});

adminAuditEventSchema.index(
  { occurredAt: -1, _id: -1 },
  { name: "idx_admin_audit_events_time" }
);
adminAuditEventSchema.index(
  { targetType: 1, targetId: 1, occurredAt: -1 },
  { name: "idx_admin_audit_events_target_time" }
);

const existingAdminAuditEventModel = mongoose.models.AdminAuditEvent;

export const AdminAuditEventModel: Model<AdminAuditEvent> =
  existingAdminAuditEventModel
    ? (existingAdminAuditEventModel as Model<AdminAuditEvent>)
    : mongoose.model<AdminAuditEvent>(
        "AdminAuditEvent",
        adminAuditEventSchema
      );
