import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { CertificateModel } from "../../../src/modules/certificates/models/certificate.model.js";
import { issueCertificateIfCourseComplete } from "../../../src/modules/certificates/services/certificate.service.js";
import type { CourseDocument } from "../../../src/modules/courses/models/course.model.js";

vi.mock("../../../src/modules/notifications/services/student-notification.service.js", () => ({
  createStudentNotification: vi.fn().mockResolvedValue(undefined)
}));

class QueryStub<T> {
  constructor(private readonly value: T) {}

  select(): this {
    return this;
  }

  lean(): this {
    return this;
  }

  exec(): Promise<T> {
    return Promise.resolve(this.value);
  }
}

const learnerId = new Types.ObjectId();
const courseId = new Types.ObjectId();
const lessonId = new Types.ObjectId().toString();
const course = {
  _id: courseId,
  title: "Foundations",
  curriculum: [{
    id: new Types.ObjectId().toString(),
    title: "Module",
    lessons: [{ id: lessonId, title: "Lesson" }]
  }]
} as unknown as CourseDocument;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("certificate issuance", () => {
  it("does not issue a certificate before every curriculum lesson is complete", async () => {
    const findLearner = vi.spyOn(AccountModel, "findById");
    const issue = vi.spyOn(CertificateModel, "findOneAndUpdate");

    await expect(
      issueCertificateIfCourseComplete(
        learnerId.toString(),
        course,
        []
      )
    ).resolves.toBeNull();
    expect(findLearner).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });

  it("issues a persisted certificate only after all lessons are complete", async () => {
    const issuedAt = new Date("2026-11-27T00:01:00.000Z");
    vi.spyOn(AccountModel, "findById").mockReturnValue(
      new QueryStub({ displayName: "Alex Learner" }) as never
    );
    const certificate = {
      _id: new Types.ObjectId(),
      courseId,
      courseTitle: "Foundations",
      learnerName: "Alex Learner",
      verificationId: "123e4567-e89b-42d3-a456-426614174000",
      issuedAt
    };
    const upsert = vi
      .spyOn(CertificateModel, "findOneAndUpdate")
      .mockReturnValue(new QueryStub(certificate) as never);

    const result = await issueCertificateIfCourseComplete(
      learnerId.toString(),
      course,
      [lessonId],
      () => issuedAt
    );

    expect(upsert).toHaveBeenCalledWith(
      { learnerAccountId: learnerId, courseId },
      {
        $setOnInsert: expect.objectContaining({
          learnerName: "Alex Learner",
          courseTitle: "Foundations",
          issuedAt
        })
      },
      { new: true, upsert: true, runValidators: true }
    );
    expect(result).toMatchObject({
      courseId: courseId.toString(),
      courseTitle: "Foundations",
      learnerName: "Alex Learner",
      issuedAt: issuedAt.toISOString()
    });
  });
});
