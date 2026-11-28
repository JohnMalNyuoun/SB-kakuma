import {
  COURSE_FIELD_LIMITS,
  COURSE_STATUSES,
  LEARNING_MODES
} from "@skillbridge/shared";
import mongoose, {
  Schema,
  type HydratedDocument,
  type Model
} from "mongoose";
import {
  canonicalizeBcp47LanguageTag,
  isManagedAssetReference
} from "../course-validation.js";
import {
  COURSE_REVIEW_EVENT_STATUS_TRANSITIONS,
  COURSE_REVIEW_EVENT_TYPES,
  type CourseReviewEvent
} from "../course-review-event.js";
import { courseSectionSchema } from "./course.model.js";

const courseSubmissionSnapshotSchema = new Schema(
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
        message: "Snapshots must have between 1 and 20 learning objectives."
      }
    },
    curriculum: {
      type: [courseSectionSchema],
      default: []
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
        message: "Snapshot language must be a valid BCP 47 language tag."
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
        message: "Snapshot thumbnail must be a managed asset reference."
      }
    }
  },
  {
    _id: false,
    strict: "throw"
  }
);

const courseSubmissionSnapshotFields = new Set(
  Object.keys(courseSubmissionSnapshotSchema.paths)
);

function rejectUnknownSubmissionSnapshotFields(value: unknown): unknown {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return value;
  }

  for (const field of Object.keys(value)) {
    if (!courseSubmissionSnapshotFields.has(field)) {
      throw new mongoose.Error.StrictModeError(
        `submissionSnapshot.${field}`
      );
    }
  }

  return value;
}

export type CourseReviewEventDocument = HydratedDocument<CourseReviewEvent>;

export const courseReviewEventSchema = new Schema<CourseReviewEvent>(
  {
    courseId: {
      type: Schema.Types.ObjectId,
      ref: "Course",
      required: true
    },
    actorAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    eventType: {
      type: String,
      enum: COURSE_REVIEW_EVENT_TYPES,
      required: true
    },
    previousStatus: {
      type: String,
      enum: COURSE_STATUSES,
      required: true
    },
    newStatus: {
      type: String,
      enum: COURSE_STATUSES,
      required: true
    },
    occurredAt: {
      type: Date,
      required: true
    },
    rejectionReason: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: COURSE_FIELD_LIMITS.rejectionReasonMaxLength
    },
    submissionEventId: {
      type: Schema.Types.ObjectId,
      ref: "CourseReviewEvent"
    },
    submissionSnapshot: {
      type: courseSubmissionSnapshotSchema,
      set: rejectUnknownSubmissionSnapshotFields
    }
  },
  {
    collection: "course_review_events",
    strict: "throw",
    versionKey: false
  }
);

courseReviewEventSchema.pre("validate", function validateEventInvariant() {
  const allowedTransitions =
    COURSE_REVIEW_EVENT_STATUS_TRANSITIONS[this.eventType];
  const hasValidTransition = allowedTransitions?.some(
    ([previousStatus, newStatus]) =>
      previousStatus === this.previousStatus &&
      newStatus === this.newStatus
  );

  if (!hasValidTransition) {
    this.invalidate(
      "newStatus",
      "Event type does not match the recorded course status transition."
    );
  }

  if (this.eventType === "submitted") {
    if (!this.submissionSnapshot) {
      this.invalidate(
        "submissionSnapshot",
        "Submission events require a course snapshot."
      );
    }
    if (this.submissionEventId) {
      this.invalidate(
        "submissionEventId",
        "Submission events cannot reference another submission event."
      );
    }
    if (this.rejectionReason !== undefined) {
      this.invalidate(
        "rejectionReason",
        "Submission events cannot contain a rejection reason."
      );
    }
    return;
  }

  if (!this.submissionEventId) {
    this.invalidate(
      "submissionEventId",
      "Review and decision events require a submission event reference."
    );
  }
  if (this.submissionSnapshot) {
    this.invalidate(
      "submissionSnapshot",
      "Only submission events can contain a course snapshot."
    );
  }

  if (this.eventType === "rejected") {
    if (!this.rejectionReason?.trim()) {
      this.invalidate(
        "rejectionReason",
        "Rejection events require a non-empty reason."
      );
    }
  } else if (this.rejectionReason !== undefined) {
    this.invalidate(
      "rejectionReason",
      "Only rejection events can contain a rejection reason."
    );
  }
});

courseReviewEventSchema.index(
  { courseId: 1, occurredAt: 1, _id: 1 },
  { name: "idx_course_review_events_course_time_id" }
);

courseReviewEventSchema.index(
  { courseId: 1, eventType: 1, occurredAt: -1, _id: -1 },
  { name: "idx_course_review_events_course_type_time_id" }
);

const existingCourseReviewEventModel =
  mongoose.models.CourseReviewEvent;

export const CourseReviewEventModel: Model<CourseReviewEvent> =
  existingCourseReviewEventModel
    ? (existingCourseReviewEventModel as Model<CourseReviewEvent>)
    : mongoose.model<CourseReviewEvent>(
        "CourseReviewEvent",
        courseReviewEventSchema
      );
