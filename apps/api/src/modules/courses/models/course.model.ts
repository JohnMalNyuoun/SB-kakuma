import {
  COURSE_FIELD_LIMITS,
  COURSE_STATUSES,
  LEARNING_MODES,
  COURSE_CURRICULUM_LIMITS,
  type CourseSection,
  type CourseStatus,
  type LearningMode
} from "@skillbridge/shared";
import mongoose, {
  Schema,
  Types,
  type HydratedDocument,
  type Model
} from "mongoose";
import { canonicalizeBcp47LanguageTag, isManagedAssetReference } from "../course-validation.js";

export interface Course {
  createdAt?: Date;
  updatedAt?: Date;
  ownerAccountId: Types.ObjectId;
  institutionId?: Types.ObjectId;
  title: string;
  description: string;
  learningObjectives: string[];
  curriculum: CourseSection[];
  category: string;
  level: string;
  language: string;
  learningMode: LearningMode;
  thumbnailAssetRef?: string;
  status: CourseStatus;
  submittedAt?: Date;
  publishedAt?: Date;
  rejectionReason?: string;
}

export type CourseDocument = HydratedDocument<Course>;

const courseResourceSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: COURSE_CURRICULUM_LIMITS.resourceTitleMaxLength
    },
    url: {
      type: String,
      required: true,
      maxlength: 2048,
      validate: {
        validator: (value: string) => {
          try {
            return new URL(value).protocol === "https:";
          } catch {
            return false;
          }
        },
        message: "Course resources must use HTTPS URLs."
      }
    }
  },
  { _id: false, strict: "throw" }
);

const courseLessonSchema = new Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => new Types.ObjectId().toString(),
      match: /^[a-f\d]{24}$/i
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: COURSE_CURRICULUM_LIMITS.lessonTitleMaxLength
    },
    contentType: {
      type: String,
      enum: ["text", "video"],
      required: true
    },
    content: {
      type: String,
      trim: true,
      maxlength: COURSE_CURRICULUM_LIMITS.lessonTextMaxLength
    },
    videoUrl: {
      type: String,
      maxlength: 2048,
      validate: {
        validator: (value: string | undefined) => {
          if (value === undefined) {
            return true;
          }
          try {
            return new URL(value).protocol === "https:";
          } catch {
            return false;
          }
        },
        message: "Video lessons must use HTTPS URLs."
      }
    },
    resources: {
      type: [courseResourceSchema],
      default: []
    }
  },
  { _id: false, strict: "throw" }
);

export const courseSectionSchema = new Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => new Types.ObjectId().toString(),
      match: /^[a-f\d]{24}$/i
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: COURSE_CURRICULUM_LIMITS.lessonTitleMaxLength
    },
    lessons: {
      type: [courseLessonSchema],
      default: [],
      validate: {
        validator: (value: unknown) =>
          Array.isArray(value) &&
          value.length >= 1 &&
          value.length <= COURSE_CURRICULUM_LIMITS.lessonsPerSection,
        message: "Course sections must contain between 1 and 50 lessons."
      }
    }
  },
  { _id: false, strict: "throw" }
);

function serializeCourseDocument(
  _document: unknown,
  serialized: Record<string, unknown>
): Record<string, unknown> {
  const id = serialized._id;
  if (id instanceof Types.ObjectId) {
    serialized.id = id.toString();
  }

  delete serialized._id;
  delete serialized.__v;
  delete serialized.ownerAccountId;
  delete serialized.institutionId;
  delete serialized.rejectionReason;
  return serialized;
}

export const courseSchema = new Schema<Course>(
  {
    ownerAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    institutionId: {
      type: Schema.Types.ObjectId,
      ref: "Institution",
      required: false
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: COURSE_FIELD_LIMITS.titleMinLength,
      maxlength: COURSE_FIELD_LIMITS.titleMaxLength
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: COURSE_FIELD_LIMITS.descriptionMaxLength
    },
    learningObjectives: {
      type: [
        {
          type: String,
          required: true,
          trim: true,
          minlength: 1,
          maxlength: COURSE_FIELD_LIMITS.learningObjectiveMaxLength
        }
      ],
      required: true,
      default: undefined,
      validate: {
        validator: (value: string[]) =>
          Array.isArray(value) &&
          value.length >= COURSE_FIELD_LIMITS.learningObjectivesMinCount &&
          value.length <= COURSE_FIELD_LIMITS.learningObjectivesMaxCount,
        message: "Courses must have between 1 and 20 learning objectives."
      }
    },
    curriculum: {
      type: [courseSectionSchema],
      default: [],
      validate: {
        validator: (value: unknown) =>
          Array.isArray(value) &&
          value.length <= COURSE_CURRICULUM_LIMITS.sections,
        message: "Courses cannot contain more than 30 sections."
      }
    },
    category: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: COURSE_FIELD_LIMITS.categoryMaxLength
    },
    level: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: COURSE_FIELD_LIMITS.levelMaxLength
    },
    language: {
      type: String,
      required: true,
      trim: true,
      maxlength: COURSE_FIELD_LIMITS.languageMaxLength,
      validate: {
        validator: (value: string) =>
          canonicalizeBcp47LanguageTag(value) !== null,
        message: "Language must be a valid BCP 47 language tag."
      }
    },
    learningMode: {
      type: String,
      enum: LEARNING_MODES,
      required: true
    },
    thumbnailAssetRef: {
      type: String,
      trim: true,
      maxlength: COURSE_FIELD_LIMITS.thumbnailAssetRefMaxLength,
      validate: {
        validator: isManagedAssetReference,
        message: "Thumbnail must be a managed asset reference."
      }
    },
    status: {
      type: String,
      enum: COURSE_STATUSES,
      required: true,
      default: "draft"
    },
    submittedAt: {
      type: Date
    },
    publishedAt: {
      type: Date
    },
    rejectionReason: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: COURSE_FIELD_LIMITS.rejectionReasonMaxLength
    }
  },
  {
    collection: "courses",
    strict: "throw",
    timestamps: true,
    toJSON: { transform: serializeCourseDocument }
  }
);

courseSchema.pre("validate", function normalizeLanguageTag() {
  if (typeof this.language === "string") {
    const canonicalLanguage = canonicalizeBcp47LanguageTag(this.language);
    if (canonicalLanguage !== null) {
      this.language = canonicalLanguage;
    }
  }
});

courseSchema.index(
  { ownerAccountId: 1, status: 1, updatedAt: -1 },
  { name: "idx_courses_owner_status_updated_at" }
);

courseSchema.index(
  { status: 1, submittedAt: 1 },
  { name: "idx_courses_status_submitted_at" }
);

courseSchema.index(
  { institutionId: 1, status: 1 },
  { name: "idx_courses_institution_status" }
);

courseSchema.index(
  { status: 1, publishedAt: -1, _id: -1 },
  { name: "idx_courses_status_published_at_id" }
);

const existingCourseModel = mongoose.models.Course;

export const CourseModel: Model<Course> = existingCourseModel
  ? (existingCourseModel as Model<Course>)
  : mongoose.model<Course>("Course", courseSchema);
