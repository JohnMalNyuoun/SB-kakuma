import type { CourseStatus } from "@skillbridge/shared";
import type { ClientSession } from "mongoose";
import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseReviewEventInput } from "../../../src/modules/courses/course-review-event.js";

const modelMocks = vi.hoisted(() => ({
  create: vi.fn(),
  find: vi.fn(),
  findOne: vi.fn()
}));

vi.mock(
  "../../../src/modules/courses/models/course-review-event.model.js",
  () => ({
    CourseReviewEventModel: modelMocks
  })
);

import {
  appendCourseReviewEvent,
  findLatestCourseSubmissionEvent,
  listCourseReviewEvents
} from "../../../src/modules/courses/repositories/course-review-event.repository.js";

function createQuery(value: unknown) {
  return {
    exec: vi.fn().mockResolvedValue(value),
    limit: vi.fn().mockReturnThis(),
    session: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis()
  };
}

function validSubmissionEvent(): CourseReviewEventInput {
  return {
    courseId: new Types.ObjectId(),
    actorAccountId: new Types.ObjectId(),
    eventType: "submitted",
    previousStatus: "draft",
    newStatus: "submitted" satisfies CourseStatus,
    occurredAt: new Date("2026-01-02T03:04:05.000Z"),
    submissionSnapshot: {
      ownerAccountId: new Types.ObjectId(),
      title: "Introductory Biology",
      description: "An introductory course.",
      learningObjectives: ["Describe cellular structures."],
      category: "science",
      level: "beginner",
      language: "en-US",
      learningMode: "online"
    }
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("course review event repository", () => {
  it("appends an event using the caller-provided session", async () => {
    const session = { inTransaction: () => true } as ClientSession;
    const input = validSubmissionEvent();
    const event = { id: "event-1" };
    modelMocks.create.mockResolvedValue([event]);

    await expect(appendCourseReviewEvent(input, session)).resolves.toBe(event);
    expect(modelMocks.create).toHaveBeenCalledWith([input], { session });
  });

  it("retrieves a bounded course history in deterministic chronological order", async () => {
    const courseId = new Types.ObjectId();
    const session = { inTransaction: () => true } as ClientSession;
    const events = [{ id: "event-1" }];
    const query = createQuery(events);
    modelMocks.find.mockReturnValue(query);

    await expect(
      listCourseReviewEvents(courseId, { limit: 25 }, session)
    ).resolves.toBe(events);
    expect(modelMocks.find).toHaveBeenCalledWith({ courseId });
    expect(query.sort).toHaveBeenCalledWith({ occurredAt: 1, _id: 1 });
    expect(query.limit).toHaveBeenCalledWith(25);
    expect(query.session).toHaveBeenCalledWith(session);
    expect(query.exec).toHaveBeenCalledOnce();
  });

  it("uses the timestamp and ID cursor to continue history without duplicates", async () => {
    const courseId = new Types.ObjectId();
    const cursorDate = new Date("2026-01-02T03:04:05.000Z");
    const cursorId = new Types.ObjectId();
    const query = createQuery([]);
    modelMocks.find.mockReturnValue(query);

    await listCourseReviewEvents(courseId, {
      limit: 10,
      after: { occurredAt: cursorDate, id: cursorId }
    });

    expect(modelMocks.find).toHaveBeenCalledWith({
      courseId,
      $or: [
        { occurredAt: { $gt: cursorDate } },
        { occurredAt: cursorDate, _id: { $gt: cursorId } }
      ]
    });
    expect(query.sort).toHaveBeenCalledWith({ occurredAt: 1, _id: 1 });
  });

  it("rejects invalid page sizes", async () => {
    await expect(
      listCourseReviewEvents(new Types.ObjectId(), { limit: 101 })
    ).rejects.toThrow(RangeError);
  });

  it("finds the latest submission event in deterministic order within the supplied session", async () => {
    const courseId = new Types.ObjectId();
    const session = { inTransaction: () => true } as ClientSession;
    const event = { id: "submission-event" };
    const query = createQuery(event);
    modelMocks.findOne.mockReturnValue(query);

    await expect(
      findLatestCourseSubmissionEvent(courseId, session)
    ).resolves.toBe(event);
    expect(modelMocks.findOne).toHaveBeenCalledWith({
      courseId,
      eventType: "submitted"
    });
    expect(query.sort).toHaveBeenCalledWith({ occurredAt: -1, _id: -1 });
    expect(query.session).toHaveBeenCalledWith(session);
    expect(query.exec).toHaveBeenCalledOnce();
  });
});
