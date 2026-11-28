import type { AuthenticatedUserContext } from "../../../src/middleware/authentication.js";
import mongoose, { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminAuditEventModel } from "../../../src/modules/admin/models/admin-audit-event.model.js";
import { reviewAdminCourse } from "../../../src/modules/admin/services/course-moderation.service.js";
import { getAdminCourse } from "../../../src/modules/admin/services/admin-query.service.js";
import { CourseModel } from "../../../src/modules/courses/models/course.model.js";
import { CourseReviewEventModel } from "../../../src/modules/courses/models/course-review-event.model.js";

vi.mock("../../../src/modules/admin/services/admin-query.service.js", () => ({
  getAdminCourse: vi.fn()
}));

class QueryStub<T> {
  constructor(private readonly value: T) {}

  select(): this { return this; }
  session(): this { return this; }
  sort(): this { return this; }
  exec(): Promise<T> { return Promise.resolve(this.value); }
}

const courseId = new Types.ObjectId();
const ownerId = new Types.ObjectId();
const actorId = new Types.ObjectId();
const submissionEventId = new Types.ObjectId();
const actor: AuthenticatedUserContext = {
  id: actorId.toString(),
  email: "admin@example.org",
  fullName: "Platform Admin",
  role: "platform_admin",
  status: "active",
  emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z")
};
const courseDetail = {
  id: courseId.toString(),
  title: "Test course",
  description: "Test course description.",
  learningObjectives: ["Learn the basics."],
  category: "General",
  level: "Beginner",
  language: "en",
  learningMode: "online" as const,
  status: "published" as const,
  owner: {
    id: ownerId.toString(),
    fullName: "Course owner",
    email: "owner@example.org"
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-11-27T00:00:00.000Z",
  publishedAt: "2026-11-27T00:00:00.000Z",
  reviewHistory: []
};

function mockTransaction() {
  const session = {
    withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
    endSession: vi.fn(async () => {})
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  return session;
}

function mockCourse(status: "submitted" | "under_review" | "published") {
  const courseQuery = new QueryStub({
    _id: courseId,
    ownerAccountId: ownerId,
    status
  });
  vi.spyOn(CourseModel, "findById").mockReturnValue(courseQuery as never);
  vi.spyOn(CourseModel, "updateOne").mockReturnValue(
    new QueryStub({ modifiedCount: 1 }) as never
  );
  vi.spyOn(CourseReviewEventModel, "findOne").mockReturnValue(
    {
      sort: vi.fn().mockReturnThis(),
      session: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue({
        _id: submissionEventId
      })
    } as never
  );
  vi.spyOn(CourseReviewEventModel, "create").mockResolvedValue([
    { _id: new Types.ObjectId() }
  ] as never);
  vi.spyOn(AdminAuditEventModel, "create").mockResolvedValue([
    { _id: new Types.ObjectId() }
  ] as never);
  vi.mocked(getAdminCourse).mockResolvedValue(courseDetail);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("course moderation service", () => {
  it("publishes submitted courses through under-review and records both histories atomically", async () => {
    const session = mockTransaction();
    mockCourse("submitted");
    const updates = vi.mocked(CourseModel.updateOne);

    await reviewAdminCourse(
      courseId.toString(),
      actor,
      { action: "publish" },
      false,
      () => new Date("2026-11-27T00:00:00.000Z")
    );

    expect(updates).toHaveBeenNthCalledWith(
      1,
      { _id: courseId, status: "submitted" },
      expect.objectContaining({ $set: { status: "under_review" } }),
      expect.objectContaining({ session, runValidators: true })
    );
    expect(updates).toHaveBeenNthCalledWith(
      2,
      { _id: courseId, status: "under_review" },
      expect.objectContaining({
        $set: {
          status: "published",
          publishedAt: new Date("2026-11-27T00:00:00.000Z")
        }
      }),
      expect.objectContaining({ session, runValidators: true })
    );
    expect(CourseReviewEventModel.create).toHaveBeenCalledTimes(2);
    expect(AdminAuditEventModel.create).toHaveBeenCalledWith(
      [expect.objectContaining({
        actorAccountId: actorId,
        action: "course.published",
        targetType: "course",
        targetId: courseId.toString()
      })],
      { session }
    );
    expect(getAdminCourse).toHaveBeenCalledWith(courseId.toString());
  });

  it("archives only published courses and requires an audit reason", async () => {
    const session = mockTransaction();
    mockCourse("published");

    await reviewAdminCourse(
      courseId.toString(),
      actor,
      { action: "archive", reason: "Course content is no longer current." }
    );

    expect(CourseModel.updateOne).toHaveBeenCalledWith(
      { _id: courseId, status: "published" },
      expect.objectContaining({ $set: { status: "archived" } }),
      expect.objectContaining({ session, runValidators: true })
    );
    expect(AdminAuditEventModel.create).toHaveBeenCalledWith(
      [expect.objectContaining({
        action: "course.archived",
        reason: "Course content is no longer current."
      })],
      { session }
    );
  });

  it("does not allow a Platform Admin to moderate a course they own", async () => {
    mockTransaction();
    vi.spyOn(CourseModel, "findById").mockReturnValue(
      new QueryStub({
        _id: courseId,
        ownerAccountId: actorId,
        status: "submitted"
      }) as never
    );
    const update = vi.spyOn(CourseModel, "updateOne");

    await expect(
      reviewAdminCourse(courseId.toString(), actor, { action: "publish" })
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("does not return success when an audit write fails inside the transaction", async () => {
    mockTransaction();
    mockCourse("under_review");
    vi.mocked(getAdminCourse).mockClear();
    vi.spyOn(AdminAuditEventModel, "create").mockRejectedValue(
      new Error("audit persistence failed")
    );

    await expect(
      reviewAdminCourse(courseId.toString(), actor, { action: "publish" })
    ).rejects.toThrow("audit persistence failed");
    expect(getAdminCourse).not.toHaveBeenCalled();
  });
});
