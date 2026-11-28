import { randomUUID } from "node:crypto";
import type { CertificateRecord } from "@skillbridge/shared";
import { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import type { CourseDocument } from "../../courses/models/course.model.js";
import { createStudentNotification } from "../../notifications/services/student-notification.service.js";
import { CertificateModel, type CertificateDocument } from "../models/certificate.model.js";

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function certificateRecord(
  certificate: CertificateDocument
): CertificateRecord {
  return {
    id: certificate._id.toString(),
    courseId: certificate.courseId.toString(),
    courseTitle: certificate.courseTitle,
    learnerName: certificate.learnerName,
    verificationId: certificate.verificationId,
    issuedAt: certificate.issuedAt.toISOString()
  };
}

export async function issueCertificateIfCourseComplete(
  learnerAccountId: string,
  course: CourseDocument,
  completedLessonIds: readonly string[],
  now: () => Date = () => new Date()
): Promise<CertificateRecord | null> {
  const lessonIds = (course.curriculum ?? []).flatMap((section) =>
    section.lessons.map((lesson) => lesson.id)
  );
  if (
    lessonIds.length === 0 ||
    lessonIds.some((lessonId) => !completedLessonIds.includes(lessonId))
  ) {
    return null;
  }

  const learner = await AccountModel.findById(learnerAccountId)
    .select("displayName")
    .lean()
    .exec();
  if (!learner) {
    throw new HttpError(404, "NOT_FOUND", "Learner account was not found.");
  }

  const key = {
    learnerAccountId: new Types.ObjectId(learnerAccountId),
    courseId: course._id
  };
  let certificate: CertificateDocument | null;
  try {
    certificate = await CertificateModel.findOneAndUpdate(
      key,
      {
        $setOnInsert: {
          ...key,
          learnerName: learner.displayName,
          courseTitle: course.title,
          verificationId: randomUUID(),
          issuedAt: now()
        }
      },
      { new: true, upsert: true, runValidators: true }
    ).exec();
  } catch (error: unknown) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
    certificate = await CertificateModel.findOne(key).exec();
    if (!certificate) {
      throw error;
    }
  }

  if (!certificate) {
    throw new Error("Certificate creation returned no record.");
  }

  const record = certificateRecord(certificate);
  await createStudentNotification({
    learnerAccountId,
    type: "certificate",
    title: "Course certificate earned",
    message: `Your certificate for ${record.courseTitle} is ready to verify.`,
    targetUrl: `/certificates/verify/${record.verificationId}`,
    dedupeKey: `certificate:${record.id}`,
    createdAt: record.issuedAt ? new Date(record.issuedAt) : now()
  });
  return record;
}

export async function listLearnerCertificates(
  learnerAccountId: string
): Promise<CertificateRecord[]> {
  const certificates = await CertificateModel.find({
    learnerAccountId: new Types.ObjectId(learnerAccountId)
  })
    .sort({ issuedAt: -1, _id: -1 })
    .limit(100)
    .exec();
  return certificates.map(certificateRecord);
}

export async function findCertificateForVerification(
  verificationId: string
): Promise<CertificateRecord | null> {
  if (!/^[a-f\d-]{36}$/i.test(verificationId)) {
    return null;
  }
  const certificate = await CertificateModel.findOne({ verificationId })
    .exec();
  return certificate ? certificateRecord(certificate) : null;
}
