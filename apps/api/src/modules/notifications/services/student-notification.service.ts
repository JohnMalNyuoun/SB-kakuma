import type {
  CourseAnnouncementRecord,
  NotificationType,
  StudentNotificationRecord
} from "@skillbridge/shared";
import { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { CourseModel } from "../../courses/models/course.model.js";
import { EnrollmentModel } from "../../enrollments/models/enrollment.model.js";
import { StudentNotificationModel } from "../models/student-notification.model.js";
import { CourseAnnouncementModel } from "../models/course-announcement.model.js";

const MAX_NOTIFICATION_HISTORY = 100;

export interface NewStudentNotification {
  learnerAccountId: string;
  type: NotificationType;
  title: string;
  message: string;
  targetUrl?: string;
  dedupeKey: string;
  createdAt?: Date;
}

function notificationRecord(document: {
  _id: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  targetUrl?: string | undefined;
  createdAt: Date;
  readAt?: Date | undefined;
}): StudentNotificationRecord {
  return {
    id: document._id.toString(),
    type: document.type,
    title: document.title,
    message: document.message,
    ...(document.targetUrl ? { targetUrl: document.targetUrl } : {}),
    createdAt: document.createdAt.toISOString(),
    ...(document.readAt ? { readAt: document.readAt.toISOString() } : {})
  };
}

export async function createStudentNotification(
  input: NewStudentNotification
): Promise<void> {
  if (!/^[a-f\d]{24}$/i.test(input.learnerAccountId)) {
    throw new HttpError(400, "VALIDATION_ERROR", "Notification recipient is invalid.");
  }
  await StudentNotificationModel.updateOne(
    {
      learnerAccountId: new Types.ObjectId(input.learnerAccountId),
      dedupeKey: input.dedupeKey
    },
    {
      $setOnInsert: {
        ...input,
        learnerAccountId: new Types.ObjectId(input.learnerAccountId),
        createdAt: input.createdAt ?? new Date()
      }
    },
    { upsert: true, runValidators: true }
  ).exec();
}

export async function publishCourseAnnouncement(
  actorAccountId: string,
  courseId: string,
  title: string,
  message: string,
  institutionId?: string
): Promise<number> {
  if (
    !/^[a-f\d]{24}$/i.test(actorAccountId) ||
    !/^[a-f\d]{24}$/i.test(courseId)
    || (institutionId !== undefined && !/^[a-f\d]{24}$/i.test(institutionId))
  ) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }
  const course = await CourseModel.findOne({
    _id: new Types.ObjectId(courseId),
    ...(institutionId
      ? { institutionId: new Types.ObjectId(institutionId) }
      : {
          ownerAccountId: new Types.ObjectId(actorAccountId),
          institutionId: { $exists: false }
        }),
    status: "published"
  })
    .select("_id title")
    .exec();
  if (!course) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }
  const announcement = await CourseAnnouncementModel.create({
    courseId: course._id,
    authorAccountId: new Types.ObjectId(actorAccountId),
    title,
    message
  });
  const enrolledLearners = await EnrollmentModel.find({
    courseId: course._id
  })
    .select("learnerAccountId")
    .lean()
    .exec();
  const announcementKey = announcement._id.toString();
  await Promise.all(
    enrolledLearners.map((enrollment) =>
      createStudentNotification({
        learnerAccountId: enrollment.learnerAccountId.toString(),
        type: "announcement",
        title,
        message,
        targetUrl: `/courses/${course._id.toString()}`,
        dedupeKey: `announcement:${announcementKey}`
      })
    )
  );
  return enrolledLearners.length;
}

export async function listInstructorCourseAnnouncements(
  instructorAccountId: string,
  courseId: string
): Promise<CourseAnnouncementRecord[]> {
  if (
    !/^[a-f\d]{24}$/i.test(instructorAccountId) ||
    !/^[a-f\d]{24}$/i.test(courseId)
  ) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }
  const course = await CourseModel.findOne({
    _id: new Types.ObjectId(courseId),
    ownerAccountId: new Types.ObjectId(instructorAccountId),
    institutionId: { $exists: false }
  })
    .select("_id")
    .exec();
  if (!course) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }
  const announcements = await CourseAnnouncementModel.find({
    courseId: course._id,
    authorAccountId: new Types.ObjectId(instructorAccountId)
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .exec();
  return announcements.map((announcement) => ({
    id: announcement._id.toString(),
    courseId: announcement.courseId.toString(),
    title: announcement.title,
    message: announcement.message,
    createdAt: announcement.createdAt.toISOString()
  }));
}

export async function listStudentNotifications(
  learnerAccountId: string
): Promise<{ items: StudentNotificationRecord[]; unreadCount: number }> {
  const learnerId = new Types.ObjectId(learnerAccountId);
  const [documents, unreadCount] = await Promise.all([
    StudentNotificationModel.find({ learnerAccountId: learnerId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_NOTIFICATION_HISTORY)
      .exec(),
    StudentNotificationModel.countDocuments({
      learnerAccountId: learnerId,
      readAt: { $exists: false }
    }).exec()
  ]);
  return {
    items: documents.map(notificationRecord),
    unreadCount
  };
}

export async function markStudentNotificationRead(
  learnerAccountId: string,
  notificationId: string,
  now: () => Date = () => new Date()
): Promise<StudentNotificationRecord> {
  if (!/^[a-f\d]{24}$/i.test(notificationId)) {
    throw new HttpError(404, "NOT_FOUND", "Notification was not found.");
  }
  const document = await StudentNotificationModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(notificationId),
      learnerAccountId: new Types.ObjectId(learnerAccountId)
    },
    { $set: { readAt: now() } },
    { new: true, runValidators: true }
  ).exec();
  if (!document) {
    throw new HttpError(404, "NOT_FOUND", "Notification was not found.");
  }
  return notificationRecord(document);
}

export async function markAllStudentNotificationsRead(
  learnerAccountId: string,
  now: () => Date = () => new Date()
): Promise<void> {
  await StudentNotificationModel.updateMany(
    {
      learnerAccountId: new Types.ObjectId(learnerAccountId),
      readAt: { $exists: false }
    },
    { $set: { readAt: now() } }
  ).exec();
}
