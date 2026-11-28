import type { Types } from "mongoose";
import type { ClientSession, FilterQuery } from "mongoose";
import {
  CourseReviewEventModel,
  type CourseReviewEventDocument
} from "../models/course-review-event.model.js";
import type {
  CourseReviewEvent,
  CourseReviewEventInput
} from "../course-review-event.js";

const DEFAULT_EVENT_PAGE_SIZE = 50;
const MAX_EVENT_PAGE_SIZE = 100;

export interface CourseReviewEventCursor {
  occurredAt: Date;
  id: Types.ObjectId;
}

export interface ListCourseReviewEventsOptions {
  limit?: number;
  after?: CourseReviewEventCursor;
}

function validateEventPageSize(limit: number): void {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_EVENT_PAGE_SIZE
  ) {
    throw new RangeError(
      `Course review event page size must be between 1 and ${MAX_EVENT_PAGE_SIZE}.`
    );
  }
}

/**
 * Uses the caller's session; it does not create or commit a transaction.
 */
export async function appendCourseReviewEvent(
  input: CourseReviewEventInput,
  session: ClientSession
): Promise<CourseReviewEventDocument> {
  const [event] = await CourseReviewEventModel.create([input], { session });

  if (!event) {
    throw new Error("Course review event persistence returned no document.");
  }

  return event;
}

export async function findLatestCourseSubmissionEvent(
  courseId: Types.ObjectId,
  session: ClientSession
): Promise<CourseReviewEventDocument | null> {
  return CourseReviewEventModel.findOne({
    courseId,
    eventType: "submitted"
  })
    .sort({ occurredAt: -1, _id: -1 })
    .session(session)
    .exec();
}

export async function listCourseReviewEvents(
  courseId: Types.ObjectId,
  options: ListCourseReviewEventsOptions = {},
  session?: ClientSession
): Promise<CourseReviewEventDocument[]> {
  const limit = options.limit ?? DEFAULT_EVENT_PAGE_SIZE;
  validateEventPageSize(limit);

  const filter: FilterQuery<CourseReviewEvent> = { courseId };
  if (options.after) {
    filter.$or = [
      { occurredAt: { $gt: options.after.occurredAt } },
      {
        occurredAt: options.after.occurredAt,
        _id: { $gt: options.after.id }
      }
    ];
  }

  let query = CourseReviewEventModel.find(filter)
    .sort({ occurredAt: 1, _id: 1 })
    .limit(limit);
  if (session) {
    query = query.session(session);
  }

  return query.exec();
}
