import mongoose, {
  Schema,
  type Types,
  type HydratedDocument,
  type Model
} from "mongoose";

export interface AttendanceRecord {
  physicalClassId: Types.ObjectId;
  learnerAccountId: Types.ObjectId;
  status: "present" | "late";
  checkedInAt: Date;
}

export type AttendanceRecordDocument = HydratedDocument<AttendanceRecord>;

const attendanceRecordSchema = new Schema<AttendanceRecord>(
  {
    physicalClassId: {
      type: Schema.Types.ObjectId,
      ref: "PhysicalClass",
      required: true
    },
    learnerAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    status: {
      type: String,
      enum: ["present", "late"],
      required: true
    },
    checkedInAt: {
      type: Date,
      required: true
    }
  },
  {
    collection: "attendance_records",
    strict: "throw",
    versionKey: false
  }
);

attendanceRecordSchema.index(
  { physicalClassId: 1, learnerAccountId: 1 },
  { unique: true, name: "uq_attendance_class_learner" }
);
attendanceRecordSchema.index(
  { learnerAccountId: 1, checkedInAt: -1 },
  { name: "idx_attendance_learner_history" }
);

const existingAttendanceRecordModel = mongoose.models.AttendanceRecord;

export const AttendanceRecordModel: Model<AttendanceRecord> =
  existingAttendanceRecordModel
    ? (existingAttendanceRecordModel as Model<AttendanceRecord>)
    : mongoose.model<AttendanceRecord>(
        "AttendanceRecord",
        attendanceRecordSchema
      );
