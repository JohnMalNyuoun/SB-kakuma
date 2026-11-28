import mongoose, {
  Schema,
  type Types,
  type HydratedDocument,
  type Model
} from "mongoose";

export interface Certificate {
  learnerAccountId: Types.ObjectId;
  courseId: Types.ObjectId;
  learnerName: string;
  courseTitle: string;
  verificationId: string;
  issuedAt: Date;
}

export type CertificateDocument = HydratedDocument<Certificate>;

const certificateSchema = new Schema<Certificate>(
  {
    learnerAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    courseId: {
      type: Schema.Types.ObjectId,
      ref: "Course",
      required: true
    },
    learnerName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    courseTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    verificationId: {
      type: String,
      required: true,
      immutable: true,
      match: /^[a-f\d-]{36}$/i
    },
    issuedAt: {
      type: Date,
      required: true
    }
  },
  {
    collection: "certificates",
    strict: "throw",
    versionKey: false
  }
);

certificateSchema.index(
  { learnerAccountId: 1, courseId: 1 },
  { unique: true, name: "uq_certificates_learner_course" }
);
certificateSchema.index(
  { verificationId: 1 },
  { unique: true, name: "uq_certificates_verification_id" }
);

const existingCertificateModel = mongoose.models.Certificate;

export const CertificateModel: Model<Certificate> = existingCertificateModel
  ? (existingCertificateModel as Model<Certificate>)
  : mongoose.model<Certificate>("Certificate", certificateSchema);
