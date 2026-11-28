import mongoose, { Schema, type Model } from "mongoose";

export interface PlatformAdminControl {
  _id: "platform_admin_status";
  revision: number;
}

export const platformAdminControlSchema = new Schema<PlatformAdminControl>(
  {
    _id: {
      type: String,
      enum: ["platform_admin_status"],
      required: true
    },
    revision: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger
    }
  },
  {
    collection: "platform_admin_control",
    strict: "throw",
    versionKey: false
  }
);

const existingPlatformAdminControlModel =
  mongoose.models.PlatformAdminControl;

export const PlatformAdminControlModel: Model<PlatformAdminControl> =
  existingPlatformAdminControlModel
    ? (existingPlatformAdminControlModel as Model<PlatformAdminControl>)
    : mongoose.model<PlatformAdminControl>(
        "PlatformAdminControl",
        platformAdminControlSchema
      );
