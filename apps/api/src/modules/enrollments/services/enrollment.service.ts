import type {
  CertificateRecord,
  CourseEnrollmentRecord,
  LearnerCourse,
  PublicCourse
} from "@skillbridge/shared";
import { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import { InstitutionModel } from "../../institutions/models/institution.model.js";
import { createStudentNotification } from "../../notifications/services/student-notification.service.js";
import { issueCertificateIfCourseComplete } from "../../certificates/services/certificate.service.js";
import { CourseModel, type CourseDocument } from "../../courses/models/course.model.js";
import { EnrollmentModel, type EnrollmentDocument } from "../models/enrollment.model.js";

const MAX_ENROLLMENTS_PER_LEARNER = 100;

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Course or enrollment was not found.");
}

function validObjectId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

function publicCourse(course: CourseDocument): PublicCourse {
  return {
    id: course._id.toString(),
    title: course.title,
    description: course.description,
    learningObjectives: course.learningObjectives,
    category: course.category,
    level: course.level,
    language: course.language,
    learningMode: course.learningMode,
    publishedAt: course.publishedAt?.toISOString() ?? null
  };
}

function learnerCourse(
  course: CourseDocument,
  instructorName?: string,
  institutionName?: string
): LearnerCourse {
  return {
    ...publicCourse(course),
    curriculum: (course.curriculum ?? []).map((section) => ({
      id: section.id,
      title: section.title,
      lessons: section.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        contentType: lesson.contentType,
        ...(lesson.content ? { content: lesson.content } : {}),
        ...(lesson.videoUrl ? { videoUrl: lesson.videoUrl } : {}),
        resources: lesson.resources.map((resource) => ({
          title: resource.title,
          url: resource.url
        }))
      }))
    })),
    ...(instructorName ? { instructorName } : {}),
    ...(institutionName ? { institutionName } : {})
  };
}

function enrollmentRecord(
  enrollment: EnrollmentDocument,
  course: CourseDocument,
  instructorName?: string,
  institutionName?: string
): CourseEnrollmentRecord {
  const lessonIds = (course.curriculum ?? []).flatMap((section) =>
    section.lessons.map((lesson) => lesson.id)
  );
  const lessonIdSet = new Set(lessonIds);
  const completedLessonIds = (enrollment.completedLessonIds ?? []).filter(
    (lessonId) => lessonIdSet.has(lessonId)
  );
  const completedLessons = completedLessonIds.length;
  const totalLessons = lessonIds.length;
  const status =
    totalLessons > 0 && completedLessons === totalLessons
      ? "completed"
      : completedLessons > 0
        ? "in_progress"
        : "not_started";
  return {
    id: enrollment._id.toString(),
    course: learnerCourse(course, instructorName, institutionName),
    completedLessonIds,
    completedLessons,
    totalLessons,
    completedObjectives: enrollment.completedObjectives,
    progressPercent:
      totalLessons > 0
        ? Math.round((completedLessons / totalLessons) * 100)
        : 0,
    status,
    enrolledAt: enrollment.enrolledAt.toISOString(),
    ...(status === "completed" && enrollment.lessonCompletedAt
      ? { completedAt: enrollment.lessonCompletedAt.toISOString() }
      : {})
  };
}

async function providerNames(courses: CourseDocument[]): Promise<{
  instructors: Map<string, string>;
  institutions: Map<string, string>;
}> {
  const ownerIds = [
    ...new Set(courses.map((course) => course.ownerAccountId.toString()))
  ];
  const institutionIds = [
    ...new Set(
      courses.flatMap((course) =>
        course.institutionId ? [course.institutionId.toString()] : []
      )
    )
  ];
  const [accounts, institutions] = await Promise.all([
    ownerIds.length
      ? AccountModel.find({ _id: { $in: ownerIds } })
          .select("_id displayName")
          .lean()
          .exec()
      : [],
    institutionIds.length
      ? InstitutionModel.find({ _id: { $in: institutionIds } })
          .select("_id displayName")
          .lean()
          .exec()
      : []
  ]);
  return {
    instructors: new Map(
      accounts.map((account) => [account._id.toString(), account.displayName])
    ),
    institutions: new Map(
      institutions.map((institution) => [
        institution._id.toString(),
        institution.displayName
      ])
    )
  };
}

export async function listLearnerEnrollments(
  learnerAccountId: string
): Promise<CourseEnrollmentRecord[]> {
  const enrollments = await EnrollmentModel.find({
    learnerAccountId: new Types.ObjectId(learnerAccountId)
  })
    .sort({ enrolledAt: -1, _id: -1 })
    .limit(MAX_ENROLLMENTS_PER_LEARNER)
    .exec();
  if (enrollments.length === 0) {
    return [];
  }

  const courses = await CourseModel.find({
    _id: { $in: enrollments.map((item) => item.courseId) }
  }).exec();
  const coursesById = new Map(
    courses.map((course) => [course._id.toString(), course])
  );
  const names = await providerNames(courses);
  return enrollments.flatMap((enrollment) => {
    const course = coursesById.get(enrollment.courseId.toString());
    return course
      ? [
          enrollmentRecord(
            enrollment,
            course,
            names.instructors.get(course.ownerAccountId.toString()),
            course.institutionId
              ? names.institutions.get(course.institutionId.toString())
              : undefined
          )
        ]
      : [];
  });
}

export async function enrollLearnerInCourse(
  learnerAccountId: string,
  courseId: string
): Promise<CourseEnrollmentRecord> {
  if (!validObjectId(courseId)) {
    throw notFound();
  }
  const course = await CourseModel.findOne({
    _id: new Types.ObjectId(courseId),
    status: "published"
  }).exec();
  if (!course) {
    throw notFound();
  }

  const learnerId = new Types.ObjectId(learnerAccountId);
  let enrollment = await EnrollmentModel.findOne({
    learnerAccountId: learnerId,
    courseId: course._id
  }).exec();
  if (!enrollment) {
    try {
      enrollment = await EnrollmentModel.create({
        learnerAccountId: learnerId,
        courseId: course._id,
        completedLessonIds: []
      });
    } catch (error) {
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== 11000
      ) {
        throw error;
      }
      enrollment = await EnrollmentModel.findOne({
        learnerAccountId: learnerId,
        courseId: course._id
      }).exec();
      if (!enrollment) {
        throw error;
      }
    }
  }
  await createStudentNotification({
    learnerAccountId,
    type: "enrollment",
    title: "Course enrollment confirmed",
    message: `You are enrolled in ${course.title}.`,
    targetUrl: `/dashboard/courses/${course._id.toString()}`,
    dedupeKey: `enrollment:${enrollment._id.toString()}`
  });
  const names = await providerNames([course]);
  return enrollmentRecord(
    enrollment,
    course,
    names.instructors.get(course.ownerAccountId.toString()),
    course.institutionId
      ? names.institutions.get(course.institutionId.toString())
      : undefined
  );
}

export async function updateLearnerEnrollmentProgress(
  learnerAccountId: string,
  enrollmentId: string,
  completedObjectives: number[],
  now: () => Date = () => new Date()
): Promise<CourseEnrollmentRecord> {
  if (!validObjectId(enrollmentId)) {
    throw notFound();
  }
  const enrollment = await EnrollmentModel.findOne({
    _id: new Types.ObjectId(enrollmentId),
    learnerAccountId: new Types.ObjectId(learnerAccountId)
  }).exec();
  if (!enrollment) {
    throw notFound();
  }
  const course = await CourseModel.findById(enrollment.courseId).exec();
  if (!course) {
    throw notFound();
  }

  const uniqueObjectives = [...new Set(completedObjectives)].sort(
    (left, right) => left - right
  );
  if (
    uniqueObjectives.some(
      (objective) =>
        !Number.isInteger(objective) ||
        objective < 0 ||
        objective >= course.learningObjectives.length
    )
  ) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Completed learning objectives are invalid."
    );
  }
  enrollment.completedObjectives = uniqueObjectives;
  if (uniqueObjectives.length === course.learningObjectives.length) {
    enrollment.status = "completed";
    enrollment.completedAt = now();
  } else {
    enrollment.status = "active";
    enrollment.set("completedAt", undefined);
  }
  await enrollment.save();
  return enrollmentRecord(enrollment, course);
}

export async function completeLearnerLesson(
  learnerAccountId: string,
  enrollmentId: string,
  lessonId: string,
  now: () => Date = () => new Date()
): Promise<{
  enrollment: CourseEnrollmentRecord;
  certificate?: CertificateRecord;
}> {
  if (!validObjectId(enrollmentId) || !validObjectId(lessonId)) {
    throw notFound();
  }
  const enrollmentKey = {
    _id: new Types.ObjectId(enrollmentId),
    learnerAccountId: new Types.ObjectId(learnerAccountId)
  };
  const enrollment = await EnrollmentModel.findOne(enrollmentKey).exec();
  if (!enrollment) {
    throw notFound();
  }
  const course = await CourseModel.findOne({
    _id: enrollment.courseId,
    status: "published"
  }).exec();
  if (!course) {
    throw notFound();
  }
  const validLessonIds = new Set(
    (course.curriculum ?? []).flatMap((section) =>
      section.lessons.map((lesson) => lesson.id)
    )
  );
  if (!validLessonIds.has(lessonId)) {
    throw notFound();
  }

  await EnrollmentModel.updateOne(
    enrollmentKey,
    { $addToSet: { completedLessonIds: lessonId } }
  ).exec();
  const updatedEnrollment = await EnrollmentModel.findOne(enrollmentKey).exec();
  if (!updatedEnrollment) {
    throw notFound();
  }
  const completedLessonIds = (updatedEnrollment.completedLessonIds ?? [])
    .filter((id) => validLessonIds.has(id));
  const record = enrollmentRecord(
    updatedEnrollment,
    course,
    undefined,
    undefined
  );
  if (record.status === "completed" && !updatedEnrollment.lessonCompletedAt) {
    const completionDate = now();
    const completionUpdate = await EnrollmentModel.updateOne(
      { ...enrollmentKey, lessonCompletedAt: { $exists: false } },
      { $set: { lessonCompletedAt: completionDate } }
    ).exec();
    if (completionUpdate.modifiedCount === 1) {
      updatedEnrollment.lessonCompletedAt = completionDate;
      record.completedAt = completionDate.toISOString();
    } else {
      const completedRecord = await EnrollmentModel.findOne(enrollmentKey)
        .select("lessonCompletedAt")
        .exec();
      if (!completedRecord?.lessonCompletedAt) {
        throw new Error("Course completion timestamp could not be persisted.");
      }
      updatedEnrollment.lessonCompletedAt = completedRecord.lessonCompletedAt;
      record.completedAt = completedRecord.lessonCompletedAt.toISOString();
    }
  }
  const certificate =
    record.status === "completed"
      ? await issueCertificateIfCourseComplete(
          learnerAccountId,
          course,
          completedLessonIds,
          now
        )
      : null;
  return {
    enrollment: record,
    ...(certificate ? { certificate } : {})
  };
}
