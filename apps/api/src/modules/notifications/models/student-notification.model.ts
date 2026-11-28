import mongoose, {
  Schema,
  type Types,
  type HydratedDocument,
  type Model
} from "mongoose";
import {
  NOTIFICATION_TYPES,
  type NotificationType
} from "@skillbridge/shared";

export interface StudentNotification {
  learnerAccountId: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  targetUrl?: string;
  dedupeKey: string;
  createdAt: Date;
  readAt?: Date;
}

export type StudentNotificationDocument =
  HydratedDocument<StudentNotification>;

const studentNotificationSchema = new Schema<StudentNotification>(
  {
    learnerAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000
    },
    targetUrl: {
      type: String,
      maxlength: 512
    },
    dedupeKey: {
      type: String,
      required: true,
      maxlength: 256
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now
    },
    readAt: {
      type: Date
    }
  },
  {
    collection: "student_notifications",
    strict: "throw",
    versionKey: false
  }
);

studentNotificationSchema.index(
  { learnerAccountId: 1, dedupeKey: 1 },
  { unique: true, name: "uq_student_notifications_learner_dedupe" }
);
studentNotificationSchema.index(
  { learnerAccountId: 1, createdAt: -1, _id: -1 },
  { name: "idx_student_notifications_learner_history" }
);

const existingStudentNotificationModel =
  mongoose.models.StudentNotification;

export const StudentNotificationModel: Model<StudentNotification> =
  existingStudentNotificationModel
    ? (existingStudentNotificationModel as Model<StudentNotification>)
    : mongoose.model<StudentNotification>(
        "StudentNotification",
        studentNotificationSchema
      );
