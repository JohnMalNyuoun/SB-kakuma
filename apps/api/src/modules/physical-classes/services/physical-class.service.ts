import { createHash, randomBytes } from "node:crypto";
import type {
  AttendanceCheckInResult,
  PhysicalClassCreateRequest,
  PhysicalClassCreateResult,
  PhysicalClassRecord
} from "@skillbridge/shared";
import { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { CourseModel } from "../../courses/models/course.model.js";
import { EnrollmentModel } from "../../enrollments/models/enrollment.model.js";
import { createStudentNotification } from "../../notifications/services/student-notification.service.js";
import { AttendanceRecordModel } from "../models/attendance-record.model.js";
import {
  PhysicalClassModel,
  type PhysicalClassDocument
} from "../models/physical-class.model.js";

const CHECK_IN_OPENS_BEFORE_START_MS = 10 * 60 * 1000;
const PRESENT_GRACE_PERIOD_MS = 5 * 60 * 1000;
const MAX_CLASS_DURATION_MS = 8 * 60 * 60 * 1000;

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Physical class was not found.");
}

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function physicalClassRecord(
  physicalClass: PhysicalClassDocument,
  courseTitle: string,
  attendanceStatus?: "present" | "late" | "absent"
): PhysicalClassRecord {
  return {
    id: physicalClass._id.toString(),
    courseId: physicalClass.courseId.toString(),
    courseTitle,
    title: physicalClass.title,
    startsAt: physicalClass.startsAt.toISOString(),
    endsAt: physicalClass.endsAt.toISOString(),
    location: physicalClass.location,
    ...(attendanceStatus ? { attendanceStatus } : {})
  };
}

export async function createInstructorPhysicalClass(
  instructorAccountId: string,
  input: PhysicalClassCreateRequest,
  now: () => Date = () => new Date()
): Promise<PhysicalClassCreateResult> {
  if (
    !/^[a-f\d]{24}$/i.test(instructorAccountId) ||
    !/^[a-f\d]{24}$/i.test(input.courseId)
  ) {
    throw notFound();
  }
  const course = await CourseModel.findOne({
    _id: new Types.ObjectId(input.courseId),
    status: "published",
    institutionId: { $exists: false }
  }).exec();
  if (!course || course.ownerAccountId.toString() !== instructorAccountId) {
    throw notFound();
  }
  if (course.learningMode === "online") {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Physical classes require an in-person or hybrid course."
    );
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const currentTime = now();
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    startsAt <= currentTime ||
    endsAt <= startsAt ||
    endsAt.getTime() - startsAt.getTime() > MAX_CLASS_DURATION_MS
  ) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Class times must be valid, in the future, and no longer than eight hours."
    );
  }

  const attendanceCode = randomBytes(18).toString("base64url");
  const physicalClass = await PhysicalClassModel.create({
    courseId: course._id,
    createdByAccountId: new Types.ObjectId(instructorAccountId),
    title: input.title.trim(),
    startsAt,
    endsAt,
    location: input.location.trim(),
    checkInCodeHash: hashCode(attendanceCode),
    createdAt: currentTime
  });
  const enrolledLearners = await EnrollmentModel.find({
    courseId: course._id
  })
    .select("learnerAccountId")
    .lean()
    .exec();
  await Promise.all(
    enrolledLearners.map((enrollment) =>
      createStudentNotification({
        learnerAccountId: enrollment.learnerAccountId.toString(),
        type: "physical_class",
        title: "New class scheduled",
        message: `${input.title} has been scheduled for ${startsAt.toLocaleString("en-US", { timeZone: "UTC" })} UTC at ${input.location}.`,
        targetUrl: "/dashboard/classes",
        dedupeKey: `physical-class:${physicalClass._id.toString()}`
      })
    )
  );
  return {
    class: physicalClassRecord(physicalClass, course.title),
    attendanceCode
  };
}

export async function listInstructorPhysicalClasses(
  instructorAccountId: string
): Promise<PhysicalClassRecord[]> {
  if (!/^[a-f\d]{24}$/i.test(instructorAccountId)) {
    throw notFound();
  }
  const courses = await CourseModel.find({
    ownerAccountId: new Types.ObjectId(instructorAccountId),
    institutionId: { $exists: false },
    status: "published",
    learningMode: { $in: ["physical", "hybrid"] }
  })
    .select("_id title")
    .exec();
  if (courses.length === 0) {
    return [];
  }
  const titles = new Map(
    courses.map((course) => [course._id.toString(), course.title])
  );
  const classes = await PhysicalClassModel.find({
    courseId: { $in: courses.map((course) => course._id) }
  })
    .sort({ startsAt: 1, _id: 1 })
    .limit(100)
    .exec();
  return classes.flatMap((physicalClass) => {
    const courseTitle = titles.get(physicalClass.courseId.toString());
    return courseTitle
      ? [physicalClassRecord(physicalClass, courseTitle)]
      : [];
  });
}

export async function listLearnerPhysicalClasses(
  learnerAccountId: string,
  now: () => Date = () => new Date()
): Promise<PhysicalClassRecord[]> {
  if (!/^[a-f\d]{24}$/i.test(learnerAccountId)) {
    throw notFound();
  }
  const enrollments = await EnrollmentModel.find({
    learnerAccountId: new Types.ObjectId(learnerAccountId)
  })
    .select("courseId")
    .exec();
  if (enrollments.length === 0) {
    return [];
  }
  const courseIds = [...new Set(enrollments.map((item) => item.courseId.toString()))];
  const courses = await CourseModel.find({
    _id: { $in: courseIds },
    status: "published",
    learningMode: { $in: ["physical", "hybrid"] }
  })
    .select("_id title")
    .exec();
  if (courses.length === 0) {
    return [];
  }
  const courseTitles = new Map(
    courses.map((course) => [course._id.toString(), course.title])
  );
  const classes = await PhysicalClassModel.find({
    courseId: { $in: courses.map((course) => course._id) }
  })
    .sort({ startsAt: 1, _id: 1 })
    .limit(100)
    .exec();
  if (classes.length === 0) {
    return [];
  }
  const attendance = await AttendanceRecordModel.find({
    learnerAccountId: new Types.ObjectId(learnerAccountId),
    physicalClassId: { $in: classes.map((item) => item._id) }
  }).exec();
  const attendanceByClass = new Map(
    attendance.map((item) => [item.physicalClassId.toString(), item.status])
  );
  const currentTime = now();
  return classes.flatMap((physicalClass) => {
    const courseTitle = courseTitles.get(physicalClass.courseId.toString());
    if (!courseTitle) {
      return [];
    }
    const recordedStatus = attendanceByClass.get(physicalClass._id.toString());
    const status =
      recordedStatus ??
      (physicalClass.endsAt < currentTime ? "absent" : undefined);
    return [physicalClassRecord(physicalClass, courseTitle, status)];
  });
}

export async function checkInLearnerToPhysicalClass(
  learnerAccountId: string,
  code: string,
  now: () => Date = () => new Date()
): Promise<AttendanceCheckInResult> {
  if (!/^[a-f\d]{24}$/i.test(learnerAccountId) || code.length < 16) {
    throw notFound();
  }
  const currentTime = now();
  const physicalClass = await PhysicalClassModel.findOne({
    checkInCodeHash: hashCode(code),
    startsAt: { $lte: new Date(currentTime.getTime() + CHECK_IN_OPENS_BEFORE_START_MS) },
    endsAt: { $gte: currentTime }
  }).exec();
  if (!physicalClass) {
    throw notFound();
  }
  const course = await CourseModel.findOne({
    _id: physicalClass.courseId,
    status: "published",
    learningMode: { $in: ["physical", "hybrid"] }
  })
    .select("title")
    .exec();
  if (!course) {
    throw notFound();
  }
  const learnerId = new Types.ObjectId(learnerAccountId);
  const enrollment = await EnrollmentModel.findOne({
    learnerAccountId: learnerId,
    courseId: physicalClass.courseId
  }).exec();
  if (!enrollment) {
    throw notFound();
  }
  const status =
    currentTime.getTime() <=
    physicalClass.startsAt.getTime() + PRESENT_GRACE_PERIOD_MS
      ? "present"
      : "late";
  const attendance = await AttendanceRecordModel.findOneAndUpdate(
    {
      physicalClassId: physicalClass._id,
      learnerAccountId: learnerId
    },
    {
      $setOnInsert: {
        physicalClassId: physicalClass._id,
        learnerAccountId: learnerId,
        status,
        checkedInAt: currentTime
      }
    },
    { new: true, upsert: true, runValidators: true }
  ).exec();
  if (!attendance) {
    throw new Error("Attendance check-in did not return a record.");
  }
  return {
    classId: physicalClass._id.toString(),
    classTitle: physicalClass.title,
    courseTitle: course.title,
    status: attendance.status,
    checkedInAt: attendance.checkedInAt.toISOString()
  };
}
