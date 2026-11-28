import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CourseModel } from "../../../src/modules/courses/models/course.model.js";
import { EnrollmentModel } from "../../../src/modules/enrollments/models/enrollment.model.js";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { issueCertificateIfCourseComplete } from "../../../src/modules/certificates/services/certificate.service.js";
import {
  completeLearnerLesson,
  enrollLearnerInCourse,
  updateLearnerEnrollmentProgress
} from "../../../src/modules/enrollments/services/enrollment.service.js";

vi.mock("../../../src/modules/notifications/services/student-notification.service.js", () => ({
  createStudentNotification: vi.fn().mockResolvedValue(undefined)
}));
vi.mock("../../../src/modules/certificates/services/certificate.service.js", () => ({
  issueCertificateIfCourseComplete: vi.fn().mockResolvedValue(null)
}));

const learnerId = new Types.ObjectId().toString();
const enrollmentId = new Types.ObjectId();
const courseId = new Types.ObjectId();

const course = {
  _id: courseId,
  ownerAccountId: new Types.ObjectId(),
  title: "Foundations",
  description: "Course overview.",
  learningObjectives: ["Understand the foundations.", "Apply the method."],
  category: "Learning",
  level: "Beginner",
  language: "en",
  learningMode: "online" as const,
  curriculum: [],
  status: "published" as const,
  publishedAt: new Date("2026-11-27T00:00:00.000Z")
};

class QueryStub<T> {
  constructor(private readonly value: T) {}

  exec(): Promise<T> {
    return Promise.resolve(this.value);
  }

  select(): this {
    return this;
  }

  lean(): this {
    return this;
  }
}

function makeEnrollment(overrides: Record<string, unknown> = {}) {
  return {
    _id: enrollmentId,
    learnerAccountId: new Types.ObjectId(learnerId),
    courseId,
    completedObjectives: [],
    status: "active",
    enrolledAt: new Date("2026-11-27T00:00:00.000Z"),
    set: vi.fn(),
    save: vi.fn(async () => undefined),
    ...overrides
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("learner enrollment persistence", () => {
  it("only enrolls in published courses and returns a persisted progress record", async () => {
    const savedEnrollment = makeEnrollment();
    const findCourse = vi
      .spyOn(CourseModel, "findOne")
      .mockReturnValue(new QueryStub(course) as never);
    vi.spyOn(EnrollmentModel, "findOne").mockReturnValue(
      new QueryStub(null) as never
    );
    const createEnrollment = vi
      .spyOn(EnrollmentModel, "create")
      .mockResolvedValue(savedEnrollment as never);
    vi.spyOn(AccountModel, "find").mockReturnValue(
      new QueryStub([
        { _id: course.ownerAccountId, displayName: "Example Instructor" }
      ]) as never
    );

    const result = await enrollLearnerInCourse(learnerId, courseId.toString());

    expect(findCourse).toHaveBeenCalledWith({
      _id: courseId,
      status: "published"
    });
    expect(createEnrollment).toHaveBeenCalledWith({
      learnerAccountId: new Types.ObjectId(learnerId),
      courseId,
      completedLessonIds: []
    });
    expect(result).toMatchObject({
      id: enrollmentId.toString(),
      course: { id: courseId.toString(), title: "Foundations" },
      completedObjectives: [],
      progressPercent: 0,
      status: "not_started"
    });
  });

  it("persists only valid objective indexes on the matching learner enrollment", async () => {
    const savedEnrollment = makeEnrollment();
    const findEnrollment = vi
      .spyOn(EnrollmentModel, "findOne")
      .mockReturnValue(new QueryStub(savedEnrollment) as never);
    vi.spyOn(CourseModel, "findById").mockReturnValue(
      new QueryStub(course) as never
    );

    const result = await updateLearnerEnrollmentProgress(
      learnerId,
      enrollmentId.toString(),
      [1, 0, 1],
      () => new Date("2026-11-27T00:01:00.000Z")
    );

    expect(findEnrollment).toHaveBeenCalledWith({
      _id: enrollmentId,
      learnerAccountId: new Types.ObjectId(learnerId)
    });
    expect(savedEnrollment.completedObjectives).toEqual([0, 1]);
    expect(savedEnrollment.status).toBe("completed");
    expect(savedEnrollment).toHaveProperty(
      "completedAt",
      new Date("2026-11-27T00:01:00.000Z")
    );
    expect(result).not.toHaveProperty("completedAt");
    expect(result.progressPercent).toBe(0);
    expect(result.status).toBe("not_started");
    expect(savedEnrollment.save).toHaveBeenCalledOnce();
  });

  it("rejects progress indexes outside the course and leaves persisted progress unchanged", async () => {
    const savedEnrollment = makeEnrollment();
    vi.spyOn(EnrollmentModel, "findOne").mockReturnValue(
      new QueryStub(savedEnrollment) as never
    );
    vi.spyOn(CourseModel, "findById").mockReturnValue(
      new QueryStub(course) as never
    );

    await expect(
      updateLearnerEnrollmentProgress(
        learnerId,
        enrollmentId.toString(),
        [2]
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR"
    });

    expect(savedEnrollment.save).not.toHaveBeenCalled();
    expect(savedEnrollment.completedObjectives).toEqual([]);
  });

  it("completes only a lesson in the learner's enrollment and persists derived completion", async () => {
    const lessonId = new Types.ObjectId().toString();
    const lessonCourse = {
      ...course,
      curriculum: [{
        id: new Types.ObjectId().toString(),
        title: "Module one",
        lessons: [{
          id: lessonId,
          title: "First lesson",
          contentType: "text" as const,
          content: "Lesson content",
          resources: []
        }]
      }]
    };
    const updatedEnrollment = makeEnrollment({
      completedLessonIds: [lessonId]
    });
    vi.spyOn(EnrollmentModel, "findOne")
      .mockReturnValueOnce(new QueryStub(makeEnrollment()) as never)
      .mockReturnValueOnce(new QueryStub(updatedEnrollment) as never);
    vi.spyOn(CourseModel, "findOne").mockReturnValue(
      new QueryStub(lessonCourse) as never
    );
    const updateEnrollment = vi
      .spyOn(EnrollmentModel, "updateOne")
      .mockReturnValue(
        new QueryStub({ modifiedCount: 1 }) as never
      );
    const now = new Date("2026-11-27T00:01:00.000Z");

    const result = await completeLearnerLesson(
      learnerId,
      enrollmentId.toString(),
      lessonId,
      () => now
    );

    expect(updateEnrollment).toHaveBeenNthCalledWith(
      1,
      {
        _id: enrollmentId,
        learnerAccountId: new Types.ObjectId(learnerId)
      },
      { $addToSet: { completedLessonIds: lessonId } }
    );
    expect(updateEnrollment).toHaveBeenNthCalledWith(
      2,
      {
        _id: enrollmentId,
        learnerAccountId: new Types.ObjectId(learnerId),
        lessonCompletedAt: { $exists: false }
      },
      { $set: { lessonCompletedAt: now } }
    );
    expect(result.enrollment).toMatchObject({
      completedLessonIds: [lessonId],
      completedLessons: 1,
      totalLessons: 1,
      progressPercent: 100,
      status: "completed",
      completedAt: now.toISOString()
    });
    expect(issueCertificateIfCourseComplete).toHaveBeenCalledOnce();
  });

  it("does not allow a learner to complete another account's lesson record", async () => {
    const findEnrollment = vi
      .spyOn(EnrollmentModel, "findOne")
      .mockReturnValue(new QueryStub(null) as never);

    await expect(
      completeLearnerLesson(
        learnerId,
        enrollmentId.toString(),
        new Types.ObjectId().toString()
      )
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    expect(findEnrollment).toHaveBeenCalledWith({
      _id: enrollmentId,
      learnerAccountId: new Types.ObjectId(learnerId)
    });
  });
});
