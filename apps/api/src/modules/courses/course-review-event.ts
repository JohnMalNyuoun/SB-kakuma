import {
  type CourseCreateRequest,
  type CourseStatus
} from "@skillbridge/shared";
import type { Types } from "mongoose";

export const COURSE_REVIEW_EVENT_TYPES = [
  "submitted",
  "review_started",
  "published",
  "rejected",
  "archived"
] as const;

export type CourseReviewEventType =
  (typeof COURSE_REVIEW_EVENT_TYPES)[number];

export type CourseSubmissionSnapshot = Omit<
  CourseCreateRequest,
  "institutionId"
> & {
  ownerAccountId: Types.ObjectId;
  institutionId?: Types.ObjectId | undefined;
};

interface CourseReviewEventBase {
  courseId: Types.ObjectId;
  actorAccountId: Types.ObjectId;
  occurredAt: Date;
}

export type CourseReviewEventInput =
  | (CourseReviewEventBase & {
      eventType: "submitted";
      previousStatus: "draft" | "rejected";
      newStatus: "submitted";
      submissionSnapshot: CourseSubmissionSnapshot;
    })
  | (CourseReviewEventBase & {
      eventType: "review_started";
      previousStatus: "submitted";
      newStatus: "under_review";
      submissionEventId: Types.ObjectId;
    })
  | (CourseReviewEventBase & {
      eventType: "published";
      previousStatus: "under_review";
      newStatus: "published";
      submissionEventId: Types.ObjectId;
    })
  | (CourseReviewEventBase & {
      eventType: "rejected";
      previousStatus: "under_review";
      newStatus: "rejected";
      rejectionReason: string;
      submissionEventId: Types.ObjectId;
    })
  | (CourseReviewEventBase & {
      eventType: "archived";
      previousStatus: "published";
      newStatus: "archived";
      submissionEventId: Types.ObjectId;
    });

export interface CourseReviewEvent {
  courseId: Types.ObjectId;
  actorAccountId: Types.ObjectId;
  eventType: CourseReviewEventType;
  previousStatus: CourseStatus;
  newStatus: CourseStatus;
  occurredAt: Date;
  rejectionReason?: string;
  submissionEventId?: Types.ObjectId;
  submissionSnapshot?: CourseSubmissionSnapshot;
}

export const COURSE_REVIEW_EVENT_STATUS_TRANSITIONS = {
  submitted: [
    ["draft", "submitted"],
    ["rejected", "submitted"]
  ],
  review_started: [["submitted", "under_review"]],
  published: [["under_review", "published"]],
  rejected: [["under_review", "rejected"]],
  archived: [["published", "archived"]]
} as const satisfies Record<
  CourseReviewEventType,
  readonly (readonly [CourseStatus, CourseStatus])[]
>;
