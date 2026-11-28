import {
  ACCOUNT_ROLES,
  ACCOUNT_STATUSES,
  type AccountRole,
  type AccountStatus
} from "@skillbridge/shared";
import mongoose, {
  Schema,
  type HydratedDocument,
  type Model
} from "mongoose";
import { normalizeEmail } from "../utils/normalize-email.js";

export interface Account {
  email: string;
  normalizedEmail: string;
  displayName: string;
  professionalTitle?: string;
  biography?: string;
  teachingExperience?: string;
  teachingSubjects?: string[];
  passwordHash: string;
  role: AccountRole;
  status: AccountStatus;
  authVersion: number;
  emailVerifiedAt: Date | null;
  emailVerificationTokenHash?: string | null;
  emailVerificationExpiresAt?: Date | null;
  emailVerificationLastSentAt?: Date | null;
  passwordChangedAt: Date | null;
  platformAdminMfaEnabled?: boolean;
  platformAdminMfaSecretEncrypted?: string | null;
  platformAdminMfaPendingSecretEncrypted?: string | null;
  platformAdminMfaChallengeId?: string | null;
  platformAdminMfaChallengeExpiresAt?: Date | null;
  platformAdminMfaFailedAttempts?: number;
  platformAdminMfaLockedUntil?: Date | null;
  platformAdminMfaRecoveryCodeHashes?: string[];
  platformAdminMfaLastUsedStep?: number | null;
}

export type AccountDocument = HydratedDocument<Account>;

function redactSensitiveAccountFields(
  _document: unknown,
  serialized: Record<string, unknown>
): Record<string, unknown> {
  delete serialized.passwordHash;
  delete serialized.authVersion;
  delete serialized.emailVerificationTokenHash;
  delete serialized.emailVerificationExpiresAt;
  delete serialized.emailVerificationLastSentAt;
  delete serialized.platformAdminMfaSecretEncrypted;
  delete serialized.platformAdminMfaPendingSecretEncrypted;
  delete serialized.platformAdminMfaChallengeId;
  delete serialized.platformAdminMfaChallengeExpiresAt;
  delete serialized.platformAdminMfaFailedAttempts;
  delete serialized.platformAdminMfaLockedUntil;
  delete serialized.platformAdminMfaRecoveryCodeHashes;
  delete serialized.platformAdminMfaLastUsedStep;
  delete serialized.__v;
  return serialized;
}

export const accountSchema = new Schema<Account>(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      maxlength: 320,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },
    normalizedEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 320
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100
    },
    professionalTitle: {
      type: String,
      trim: true,
      maxlength: 200
    },
    biography: {
      type: String,
      trim: true,
      maxlength: 2000
    },
    teachingExperience: {
      type: String,
      trim: true,
      maxlength: 2000
    },
    teachingSubjects: {
      type: [{
        type: String,
        trim: true,
        maxlength: 100
      }],
      default: undefined,
      validate: {
        validator: (value: string[] | undefined) =>
          value === undefined || value.length <= 20,
        message: "Instructor profiles can list no more than 20 subjects."
      }
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
      match: /^\$argon2id\$/,
      maxlength: 512
    },
    role: {
      type: String,
      enum: ACCOUNT_ROLES,
      required: true,
      default: "learner"
    },
    status: {
      type: String,
      enum: ACCOUNT_STATUSES,
      required: true,
      default: "pending_verification"
    },
    authVersion: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      set: (value: unknown) => {
        if (
          typeof value !== "number" ||
          !Number.isFinite(value) ||
          !Number.isInteger(value) ||
          value < 0
        ) {
          throw new mongoose.Error.CastError(
            "Number",
            value,
            "authVersion"
          );
        }
        return value;
      },
      validate: {
        validator: (value: unknown) =>
          typeof value === "number" &&
          Number.isFinite(value) &&
          Number.isInteger(value),
        message: "authVersion must be a non-negative integer."
      }
    },
    emailVerifiedAt: {
      type: Date,
      default: null
    },
    emailVerificationTokenHash: {
      type: String,
      select: false,
      match: /^[a-f\d]{64}$/i,
      maxlength: 64
    },
    emailVerificationExpiresAt: {
      type: Date,
      select: false
    },
    emailVerificationLastSentAt: {
      type: Date,
      select: false
    },
    passwordChangedAt: {
      type: Date,
      default: null
    },
    platformAdminMfaEnabled: {
      type: Boolean,
      default: false
    },
    platformAdminMfaSecretEncrypted: {
      type: String,
      select: false,
      maxlength: 256
    },
    platformAdminMfaPendingSecretEncrypted: {
      type: String,
      select: false,
      maxlength: 256
    },
    platformAdminMfaChallengeId: {
      type: String,
      select: false,
      maxlength: 64
    },
    platformAdminMfaChallengeExpiresAt: {
      type: Date,
      select: false
    },
    platformAdminMfaFailedAttempts: {
      type: Number,
      select: false,
      default: 0,
      min: 0,
      max: 5
    },
    platformAdminMfaLockedUntil: {
      type: Date,
      select: false
    },
    platformAdminMfaRecoveryCodeHashes: {
      type: [String],
      select: false,
      default: undefined
    },
    platformAdminMfaLastUsedStep: {
      type: Number,
      select: false,
      min: 0
    }
  },
  {
    collection: "accounts",
    strict: "throw",
    timestamps: true,
    toJSON: { transform: redactSensitiveAccountFields },
    toObject: { transform: redactSensitiveAccountFields }
  }
);

accountSchema.pre("validate", function normalizeAccountEmail() {
  if (typeof this.email === "string") {
    this.email = this.email.trim();
    this.normalizedEmail = normalizeEmail(this.email);
  }

  const hasVerificationHash =
    typeof this.emailVerificationTokenHash === "string";
  const hasVerificationExpiry =
    this.emailVerificationExpiresAt instanceof Date;
  if (hasVerificationHash !== hasVerificationExpiry) {
    this.invalidate(
      "emailVerificationTokenHash",
      "Email verification tokens require a hash and expiry."
    );
  }
  if (
    hasVerificationHash &&
    (this.status !== "pending_verification" || this.emailVerifiedAt !== null)
  ) {
    this.invalidate(
      "emailVerificationTokenHash",
      "Only unverified pending accounts can hold a verification token."
    );
  }
});

accountSchema.index(
  { normalizedEmail: 1 },
  { unique: true, name: "uniq_accounts_normalized_email" }
);

const existingAccountModel = mongoose.models.Account;

export const AccountModel: Model<Account> = existingAccountModel
  ? (existingAccountModel as Model<Account>)
  : mongoose.model<Account>("Account", accountSchema);
