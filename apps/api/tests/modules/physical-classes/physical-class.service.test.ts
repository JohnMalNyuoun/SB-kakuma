import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CourseModel } from "../../../src/modules/courses/models/course.model.js";
import { EnrollmentModel } from "../../../src/modules/enrollments/models/enrollment.model.js";
import { AttendanceRecordModel } from "../../../src/modules/physical-classes/models/attendance-record.model.js";
import { PhysicalClassModel } from "../../../src/modules/physical-classes/models/physical-class.model.js";
import {
  checkInLearnerToPhysicalClass,
  createInstructorPhysicalClass
} from "../../../src/modules/physical-classes/services/physical-class.service.js";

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

const instructorId = new Types.ObjectId();
const learnerId = new Types.ObjectId();
const courseId = new Types.ObjectId();
const classId = new Types.ObjectId();
const startsAt = new Date("2026-12-01T10:00:00.000Z");
const endsAt = new Date("2026-12-01T11:00:00.000Z");
const now = new Date("2026-12-01T10:02:00.000Z");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("physical class attendance", () => {
  it("stores only a hash for a class code and accepts a valid enrolled check-in", async () => {
    const course = {
      _id: courseId,
      ownerAccountId: instructorId,
      title: "Foundations",
      status: "published",
      learningMode: "physical"
    };
    vi.spyOn(CourseModel, "findOne").mockReturnValue(
      new QueryStub(course) as never
    );
    const savedClass = {
      _id: classId,
      courseId,
      title: "Opening session",
      startsAt,
      endsAt,
      location: "Room 1",
      checkInCodeHash: "hash",
      createdAt: now
    };
    vi.spyOn(PhysicalClassModel, "create").mockResolvedValue(
      savedClass as never
    );
    vi.spyOn(EnrollmentModel, "find").mockReturnValue(
      new QueryStub([]) as never
    );

    const created = await createInstructorPhysicalClass(
      instructorId.toString(),
      {
        courseId: courseId.toString(),
        title: "Opening session",
        startsAt: "2026-12-01T10:00:00.000Z",
        endsAt: "2026-12-01T11:00:00.000Z",
        location: "Room 1"
      },
      () => new Date("2026-11-30T00:00:00.000Z")
    );

    const createCall = vi.mocked(PhysicalClassModel.create).mock.calls[0]?.[0];
    expect(created.attendanceCode).toHaveLength(24);
    expect(createCall).toMatchObject({
      checkInCodeHash: createHash("sha256")
        .update(created.attendanceCode)
        .digest("hex")
    });
    expect(createCall).not.toHaveProperty("attendanceCode");

    const persistedClass = {
      _id: classId,
      courseId,
      title: "Opening session",
      startsAt,
      endsAt,
      location: "Room 1",
      checkInCodeHash: createHash("sha256")
        .update(created.attendanceCode)
        .digest("hex")
    };
    vi.spyOn(PhysicalClassModel, "findOne").mockReturnValue(
      new QueryStub(persistedClass) as never
    );
    vi.spyOn(CourseModel, "findOne").mockReturnValue(
      new QueryStub({ title: "Foundations" }) as never
    );
    vi.spyOn(EnrollmentModel, "findOne").mockReturnValue(
      new QueryStub({ _id: new Types.ObjectId() }) as never
    );
    vi.spyOn(AttendanceRecordModel, "findOneAndUpdate").mockReturnValue(
      new QueryStub({
        status: "present",
        checkedInAt: now
      }) as never
    );

    const result = await checkInLearnerToPhysicalClass(
      learnerId.toString(),
      created.attendanceCode,
      () => now
    );

    expect(result).toMatchObject({
      classId: classId.toString(),
      courseTitle: "Foundations",
      status: "present",
      checkedInAt: now.toISOString()
    });
    expect(AttendanceRecordModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        physicalClassId: classId,
        learnerAccountId: learnerId
      },
      expect.objectContaining({
        $setOnInsert: expect.objectContaining({
          status: "present",
          checkedInAt: now
        })
      }),
      { new: true, upsert: true, runValidators: true }
    );
  });

  it("rejects class check-in when the learner is not enrolled", async () => {
    const persistedClass = {
      _id: classId,
      courseId,
      title: "Opening session",
      startsAt,
      endsAt,
      location: "Room 1",
      checkInCodeHash: "hashed-code"
    };
    vi.spyOn(PhysicalClassModel, "findOne").mockReturnValue(
      new QueryStub(persistedClass) as never
    );
    vi.spyOn(CourseModel, "findOne").mockReturnValue(
      new QueryStub({ title: "Foundations" }) as never
    );
    vi.spyOn(EnrollmentModel, "findOne").mockReturnValue(
      new QueryStub(null) as never
    );
    const saveAttendance = vi.spyOn(AttendanceRecordModel, "findOneAndUpdate");

    await expect(
      checkInLearnerToPhysicalClass(learnerId.toString(), "abcdefghijklmnop", () => now)
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    expect(saveAttendance).not.toHaveBeenCalled();
  });
});
