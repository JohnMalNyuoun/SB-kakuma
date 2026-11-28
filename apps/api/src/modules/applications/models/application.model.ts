import {
  APPLICATION_STATUSES,
  type ApplicationStatus
} from "@skillbridge/shared";
import mongoose, { Schema, type Model, type Types } from "mongoose";

export type ApplicationKind = "instructor" | "institution";

export interface Application {
  applicantAccountId: Types.ObjectId;
  kind: ApplicationKind;
  status: ApplicationStatus;
  professionalSummary?: string;
  expertise?: string[];
  qualifications?: string;
  teachingExperience?: string;
  legalName?: string;
  website?: string;
  location?: string;
  registrationIdentifier?: string;
  institutionType?: string;
  description?: string;
  contactPhone?: string;
  reviewedBy?: Types.ObjectId;
  decidedAt?: Date;
  rejectionReason?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export const applicationSchema = new Schema<Application>(
  {
    applicantAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    kind: {
      type: String,
      enum: ["instructor", "institution"],
      required: true
    },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      required: true,
      default: "pending_review"
    },
    professionalSummary: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 2000
    },
    expertise: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 100 }],
      default: undefined,
      validate: {
        validator: (value: string[] | undefined) =>
          value === undefined || (value.length >= 1 && value.length <= 20),
        message: "Expertise must contain between 1 and 20 items."
      }
    },
    qualifications: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 2000
    },
    teachingExperience: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 2000
    },
    legalName: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 200
    },
    website: {
      type: String,
      trim: true,
      maxlength: 2048
    },
    location: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 300
    },
    registrationIdentifier: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 120
    },
    institutionType: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 100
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
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "Account"
    },
    decidedAt: Date,
    rejectionReason: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 1000
    }
  },
  {
    collection: "applications",
    strict: "throw",
    timestamps: true
  }
);

applicationSchema.pre("validate", function validateApplicationInvariant() {
  const isInstructor = this.kind === "instructor";
  const hasApplicantData = isInstructor
    ? Boolean(
        this.professionalSummary?.trim() &&
        this.expertise?.length &&
        this.qualifications?.trim()
      )
    : Boolean(
        this.legalName?.trim() &&
        this.website?.trim() &&
        this.location?.trim() &&
        this.registrationIdentifier?.trim()
      );

  if (!hasApplicantData) {
    this.invalidate("kind", "Application data is incomplete for its kind.");
  }
  const hasOtherKindData = isInstructor
    ? Boolean(
        this.legalName ||
        this.website ||
        this.location ||
        this.registrationIdentifier ||
        this.institutionType ||
        this.description ||
        this.contactPhone
      )
    : Boolean(
        this.professionalSummary ||
        this.expertise?.length ||
        this.qualifications ||
        this.teachingExperience
      );
  if (hasOtherKindData) {
    this.invalidate("kind", "Application contains fields for another kind.");
  }

  if (this.status === "pending_review") {
    if (this.reviewedBy || this.decidedAt || this.rejectionReason) {
      this.invalidate("status", "Pending applications cannot have a decision.");
    }
    return;
  }

  if (!this.reviewedBy || !this.decidedAt) {
    this.invalidate("status", "Decided applications require reviewer details.");
  }

  if (this.status === "rejected" && !this.rejectionReason?.trim()) {
    this.invalidate("rejectionReason", "Rejections require a reason.");
  }
  if (this.status === "approved" && this.rejectionReason !== undefined) {
    this.invalidate("rejectionReason", "Approved applications cannot have a rejection reason.");
  }
});

applicationSchema.index(
  { applicantAccountId: 1, kind: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending_review" },
    name: "uniq_pending_application_by_applicant_kind"
  }
);
applicationSchema.index(
  { status: 1, kind: 1, createdAt: 1 },
  { name: "idx_applications_review_queue" }
);

const existingApplicationModel = mongoose.models.Application;

export const ApplicationModel: Model<Application> = existingApplicationModel
  ? (existingApplicationModel as Model<Application>)
  : mongoose.model<Application>("Application", applicationSchema);
