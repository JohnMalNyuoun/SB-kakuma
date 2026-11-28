import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import {
  COURSE_REVIEW_EVENT_TYPES,
  type CourseReviewEventInput,
  type CourseSubmissionSnapshot
} from "../../../src/modules/courses/course-review-event.js";
import {
  courseReviewEventSchema,
  CourseReviewEventModel
} from "../../../src/modules/courses/models/course-review-event.model.js";

function validSnapshot(): CourseSubmissionSnapshot {
  return {
    ownerAccountId: new Types.ObjectId(),
    title: "Introductory Biology",
    description: "An introductory course.",
    learningObjectives: ["Describe cellular structures."],
    category: "science",
    level: "beginner",
    language: "en-US",
    learningMode: "online"
  };
}

function submittedEvent(
  overrides: Partial<CourseReviewEventInput> = {}
): CourseReviewEventInput {
  return {
    courseId: new Types.ObjectId(),
    actorAccountId: new Types.ObjectId(),
    eventType: "submitted",
    previousStatus: "draft",
    newStatus: "submitted",
    occurredAt: new Date("2026-01-02T03:04:05.000Z"),
    submissionSnapshot: validSnapshot(),
    ...overrides
  } as CourseReviewEventInput;
}

function decisionEvent(
  eventType: "review_started" | "published" | "rejected" | "archived"
): CourseReviewEventInput {
  const common = {
    courseId: new Types.ObjectId(),
    actorAccountId: new Types.ObjectId(),
    occurredAt: new Date("2026-01-02T03:04:05.000Z"),
    submissionEventId: new Types.ObjectId()
  };

  switch (eventType) {
    case "review_started":
      return {
        ...common,
        eventType,
        previousStatus: "submitted",
        newStatus: "under_review"
      };
    case "published":
      return {
        ...common,
        eventType,
        previousStatus: "under_review",
        newStatus: "published"
      };
    case "rejected":
      return {
        ...common,
        eventType,
        previousStatus: "under_review",
        newStatus: "rejected",
        rejectionReason: "Please add clearer learning outcomes."
      };
    case "archived":
      return {
        ...common,
        eventType,
        previousStatus: "published",
        newStatus: "archived"
      };
  }
}

describe("CourseReviewEvent model", () => {
  it("accepts each supported event type with its required evidence", async () => {
    expect(COURSE_REVIEW_EVENT_TYPES).toEqual([
      "submitted",
      "review_started",
      "published",
      "rejected",
      "archived"
    ]);

    const events = [
      submittedEvent(),
      decisionEvent("review_started"),
      decisionEvent("published"),
      decisionEvent("rejected"),
      decisionEvent("archived")
    ];

    for (const input of events) {
      await expect(
        new CourseReviewEventModel(input).validate()
      ).resolves.toBeUndefined();
    }
  });

  it("requires a bounded course snapshot on submission events only", async () => {
    const missingSnapshot = new CourseReviewEventModel({
      ...submittedEvent(),
      submissionSnapshot: undefined
    });
    await expect(missingSnapshot.validate()).rejects.toThrow();

    const snapshotOnDecision = new CourseReviewEventModel({
      ...decisionEvent("review_started"),
      submissionSnapshot: validSnapshot()
    });
    await expect(snapshotOnDecision.validate()).rejects.toThrow();

    const invalidSnapshot = new CourseReviewEventModel(
      submittedEvent({
        submissionSnapshot: {
          ...validSnapshot(),
          title: "ab"
        }
      })
    );
    await expect(invalidSnapshot.validate()).rejects.toThrow();
  });

  it("requires submission references on review and decision events", async () => {
    const missingReference = new CourseReviewEventModel({
      ...decisionEvent("published"),
      submissionEventId: undefined
    });
    await expect(missingReference.validate()).rejects.toThrow();

    const referenceOnSubmission = new CourseReviewEventModel({
      ...submittedEvent(),
      submissionEventId: new Types.ObjectId()
    });
    await expect(referenceOnSubmission.validate()).rejects.toThrow();
  });

  it("requires a rejection reason only for rejected events", async () => {
    const missingReason = new CourseReviewEventModel({
      ...decisionEvent("rejected"),
      rejectionReason: undefined
    });
    await expect(missingReason.validate()).rejects.toThrow();

    const whitespaceReason = new CourseReviewEventModel({
      ...decisionEvent("rejected"),
      rejectionReason: "   "
    });
    await expect(whitespaceReason.validate()).rejects.toThrow();

    const oversizedReason = new CourseReviewEventModel({
      ...decisionEvent("rejected"),
      rejectionReason: "r".repeat(1001)
    });
    await expect(oversizedReason.validate()).rejects.toThrow();

    const reasonOnPublished = new CourseReviewEventModel({
      ...decisionEvent("published"),
      rejectionReason: "not applicable"
    });
    await expect(reasonOnPublished.validate()).rejects.toThrow();
  });

  it("rejects mismatched event transitions and unknown fields", async () => {
    const mismatchedTransition = new CourseReviewEventModel({
      ...decisionEvent("published"),
      previousStatus: "submitted"
    });
    await expect(mismatchedTransition.validate()).rejects.toThrow();

    expect(
      () =>
        new CourseReviewEventModel({
          ...submittedEvent(),
          reviewerEmail: "reviewer@example.org"
        })
    ).toThrow();

    const snapshotWithUnknownField = new CourseReviewEventModel(
      submittedEvent({
        submissionSnapshot: {
          ...validSnapshot(),
          externalAssetUrl: "https://example.org/image.png"
        } as CourseSubmissionSnapshot
      })
    );
    await expect(snapshotWithUnknownField.validate()).rejects.toThrow();
  });

  it("declares deterministic course-history and latest-submission indexes", () => {
    expect(courseReviewEventSchema.indexes()).toContainEqual([
      { courseId: 1, occurredAt: 1, _id: 1 },
      expect.objectContaining({
        name: "idx_course_review_events_course_time_id"
      })
    ]);
    expect(courseReviewEventSchema.indexes()).toContainEqual([
      { courseId: 1, eventType: 1, occurredAt: -1, _id: -1 },
      expect.objectContaining({
        name: "idx_course_review_events_course_type_time_id"
      })
    ]);
  });
});
