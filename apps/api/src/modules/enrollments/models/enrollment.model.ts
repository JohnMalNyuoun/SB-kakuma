import mongoose, {
  Schema,
  type Types,
  type HydratedDocument,
  type Model
} from "mongoose";

export interface Enrollment {
  createdAt?: Date;
  updatedAt?: Date;
  learnerAccountId: Types.ObjectId;
  courseId: Types.ObjectId;
  completedLessonIds: string[];
  completedObjectives: number[];
  status: "active" | "completed";
  enrolledAt: Date;
  completedAt?: Date;
  lessonCompletedAt?: Date;
}

export type EnrollmentDocument = HydratedDocument<Enrollment>;

const enrollmentSchema = new Schema<Enrollment>(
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
    completedLessonIds: {
      type: [String],
      default: []
    },
    completedObjectives: {
      type: [Number],
      default: []
    },
    status: {
      type: String,
      enum: ["active", "completed"],
      default: "active",
      required: true
    },
    enrolledAt: {
      type: Date,
      default: Date.now,
      required: true
    },
    completedAt: {
      type: Date
    },
    lessonCompletedAt: {
      type: Date
    }
  },
  {
    collection: "enrollments",
    strict: "throw",
    timestamps: true
  }
);

enrollmentSchema.index(
  { learnerAccountId: 1, courseId: 1 },
  { unique: true, name: "uq_enrollments_learner_course" }
);
enrollmentSchema.index(
  { learnerAccountId: 1, enrolledAt: -1 },
  { name: "idx_enrollments_learner_enrolled_at" }
);

const existingEnrollmentModel = mongoose.models.Enrollment;

export const EnrollmentModel: Model<Enrollment> = existingEnrollmentModel
  ? (existingEnrollmentModel as Model<Enrollment>)
  : mongoose.model<Enrollment>("Enrollment", enrollmentSchema);
