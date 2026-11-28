import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface PlatformSettings {
  key: "global";
  categories: string[];
  learningLevels: string[];
  updatedBy?: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export const platformSettingsSchema = new Schema<PlatformSettings>(
  {
    key: {
      type: String,
      required: true,
      enum: ["global"],
      default: "global"
    },
    categories: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 80 }],
      required: true,
      default: [],
      validate: {
        validator: (values: string[]) =>
          values.length <= 100 && new Set(values.map((value) => value.toLocaleLowerCase())).size === values.length,
        message: "Categories must be unique and contain at most 100 entries."
      }
    },
    learningLevels: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 40 }],
      required: true,
      default: [],
      validate: {
        validator: (values: string[]) =>
          values.length <= 30 && new Set(values.map((value) => value.toLocaleLowerCase())).size === values.length,
        message: "Learning levels must be unique and contain at most 30 entries."
      }
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "Account"
    }
  },
  {
    collection: "platform_settings",
    strict: "throw",
    timestamps: true
  }
);

platformSettingsSchema.index({ key: 1 }, { unique: true, name: "uniq_platform_settings_key" });

const existingPlatformSettingsModel = mongoose.models.PlatformSettings;

export const PlatformSettingsModel: Model<PlatformSettings> =
  existingPlatformSettingsModel
    ? (existingPlatformSettingsModel as Model<PlatformSettings>)
    : mongoose.model<PlatformSettings>(
        "PlatformSettings",
        platformSettingsSchema
      );
