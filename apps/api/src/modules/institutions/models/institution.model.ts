import {
  INSTITUTION_STATUSES,
  type InstitutionStatus
} from "@skillbridge/shared";
import mongoose, { Schema, type Model } from "mongoose";

export interface Institution {
  displayName: string;
  status: InstitutionStatus;
  institutionType?: string;
  registrationIdentifier?: string;
  location?: string;
  website?: string;
  description?: string;
  contactPhone?: string;
}

export const institutionSchema = new Schema<Institution>(
  {
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200
    },
    status: {
      type: String,
      enum: INSTITUTION_STATUSES,
      required: true,
      default: "pending_review"
    },
    institutionType: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 100
    },
    registrationIdentifier: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 120
    },
    location: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 300
    },
    website: {
      type: String,
      trim: true,
      maxlength: 2048
    },
    description: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 2000
    },
    contactPhone: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 40
    }
  },
  {
    collection: "institutions",
    strict: "throw",
    timestamps: true
  }
);

institutionSchema.index(
  { status: 1, createdAt: 1 },
  { name: "idx_institutions_status_created_at" }
);

const existingInstitutionModel = mongoose.models.Institution;

export const InstitutionModel: Model<Institution> = existingInstitutionModel
  ? (existingInstitutionModel as Model<Institution>)
  : mongoose.model<Institution>("Institution", institutionSchema);
