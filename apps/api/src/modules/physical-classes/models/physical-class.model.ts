import mongoose, {
  Schema,
  type Types,
  type HydratedDocument,
  type Model
} from "mongoose";

export interface PhysicalClass {
  courseId: Types.ObjectId;
  createdByAccountId: Types.ObjectId;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string;
  checkInCodeHash: string;
  createdAt: Date;
}

export type PhysicalClassDocument = HydratedDocument<PhysicalClass>;

const physicalClassSchema = new Schema<PhysicalClass>(
  {
    courseId: {
      type: Schema.Types.ObjectId,
      ref: "Course",
      required: true
    },
    createdByAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    startsAt: {
      type: Date,
      required: true
    },
    endsAt: {
      type: Date,
      required: true
    },
    location: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300
    },
    checkInCodeHash: {
      type: String,
      required: true,
      select: false,
      match: /^[a-f\d]{64}$/i,
      immutable: true
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  {
    collection: "physical_classes",
    strict: "throw",
    versionKey: false
  }
);

physicalClassSchema.index(
  { checkInCodeHash: 1 },
  { unique: true, name: "uq_physical_classes_check_in_hash" }
);
physicalClassSchema.index(
  { courseId: 1, startsAt: 1 },
  { name: "idx_physical_classes_course_schedule" }
);

const existingPhysicalClassModel = mongoose.models.PhysicalClass;

export const PhysicalClassModel: Model<PhysicalClass> =
  existingPhysicalClassModel
    ? (existingPhysicalClassModel as Model<PhysicalClass>)
    : mongoose.model<PhysicalClass>("PhysicalClass", physicalClassSchema);
