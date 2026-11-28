import type {
  CourseCreateRequest,
  CourseSection,
  CourseSectionInput,
  CourseUpdateRequest,
  ManagedCourse
} from "@skillbridge/shared";
import { Types } from "mongoose";
import type { AuthenticatedUserContext } from "../../../middleware/authentication.js";
import { HttpError } from "../../../middleware/errors.js";
import {
  authorizeInstructorCourseCreation,
  authorizeInstructorCourseEdit,
  type CourseActor
} from "../policies/course-authorization.js";
import {
  CourseModel,
  type CourseDocument
} from "../models/course.model.js";
import {
  createCourse,
  listCoursesByInstitution,
  listCoursesByOwner
} from "../repositories/course.repository.js";

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Course was not found.");
}

function conflict(message: string): HttpError {
  return new HttpError(409, "CONFLICT", message);
}

function requireCurriculum(
  curriculum: readonly { lessons: readonly unknown[] }[] | undefined
): void {
  if (!curriculum?.some((section) => section.lessons.length > 0)) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Add at least one curriculum section and lesson before publishing."
    );
  }
}

function publishCourseDocument(
  course: CourseDocument,
  now: () => Date
): boolean {
  if (course.status === "published") {
    return false;
  }
  if (
    !["draft", "rejected", "archived", "submitted", "under_review"].includes(
      course.status
    )
  ) {
    throw conflict("This course cannot be published from its current status.");
  }
  requireCurriculum(course.curriculum);
  course.status = "published";
  course.publishedAt = now();
  course.set("submittedAt", undefined);
  course.set("rejectionReason", undefined);
  return true;
}

function isObjectId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

function localEmailVerificationAllowed(configured: boolean): boolean {
  return (
    configured &&
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS === "true"
  );
}

function toCourseActor(account: AuthenticatedUserContext): CourseActor {
  return {
    id: account.id,
    role: account.role,
    status: account.status,
    emailVerifiedAt: account.emailVerifiedAt
  };
}

function toManagedCourse(course: CourseDocument): ManagedCourse {
  return {
    id: course._id.toString(),
    title: course.title,
    description: course.description,
    learningObjectives: course.learningObjectives,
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
    category: course.category,
    level: course.level,
    language: course.language,
    learningMode: course.learningMode,
    ...(course.thumbnailAssetRef
      ? { thumbnailAssetRef: course.thumbnailAssetRef }
      : {}),
    status: course.status,
    ...(course.institutionId
      ? { institutionId: course.institutionId.toString() }
      : {}),
    ...(course.submittedAt
      ? { submittedAt: course.submittedAt.toISOString() }
      : {}),
    ...(course.publishedAt
      ? { publishedAt: course.publishedAt.toISOString() }
      : {}),
    ...(course.rejectionReason
      ? { rejectionReason: course.rejectionReason }
      : {})
  };
}

function normalizeCurriculum(
  input: CourseSectionInput[],
  existing?: CourseSection[]
): CourseSection[] {
  const existingSectionIds = new Set(
    (existing ?? []).map((section) => section.id)
  );
  const existingLessonIds = new Set(
    (existing ?? []).flatMap((section) =>
      section.lessons.map((lesson) => lesson.id)
    )
  );
  const usedIds = new Set<string>();
  const invalidId = () =>
    new HttpError(
      400,
      "VALIDATION_ERROR",
      "Curriculum identifiers must belong to this course and be unique."
    );

  const sectionId = (id: string | undefined) => {
    if (existing && id && !existingSectionIds.has(id)) {
      throw invalidId();
    }
    const resolved = id && existingSectionIds.has(id)
      ? id
      : new Types.ObjectId().toString();
    if (usedIds.has(resolved)) {
      throw invalidId();
    }
    usedIds.add(resolved);
    return resolved;
  };
  const lessonId = (id: string | undefined) => {
    if (existing && id && !existingLessonIds.has(id)) {
      throw invalidId();
    }
    const resolved = id && existingLessonIds.has(id)
      ? id
      : new Types.ObjectId().toString();
    if (usedIds.has(resolved)) {
      throw invalidId();
    }
    usedIds.add(resolved);
    return resolved;
  };

  return input.map((section) => ({
    id: sectionId(section.id),
    title: section.title,
    lessons: section.lessons.map((lesson) => ({
      id: lessonId(lesson.id),
      title: lesson.title,
      contentType: lesson.contentType,
      ...(lesson.content !== undefined ? { content: lesson.content } : {}),
      ...(lesson.videoUrl !== undefined ? { videoUrl: lesson.videoUrl } : {}),
      resources: lesson.resources
    }))
  }));
}

function editableCourse(course: CourseDocument): void {
  if (course.status === "archived") {
    throw conflict("Archived courses cannot be edited.");
  }
}

function editableInstructorCourse(course: CourseDocument): void {
  if (course.institutionId) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Institution-associated courses must be managed from the institution workspace."
    );
  }
}

export async function listInstructorCourses(
  account: AuthenticatedUserContext
): Promise<ManagedCourse[]> {
  if (
    account.role !== "instructor" ||
    (account.status !== "active" &&
      account.status !== "pending_verification")
  ) {
    throw new HttpError(403, "FORBIDDEN", "Instructor access is required.");
  }
  const courses = await listCoursesByOwner(new Types.ObjectId(account.id));
  return courses.map(toManagedCourse);
}

export async function createInstructorCourse(
  account: AuthenticatedUserContext,
  input: CourseCreateRequest,
  allowUnverifiedLocalDevelopment = false
): Promise<ManagedCourse> {
  const actor = toCourseActor(account);
  const allowLocal = localEmailVerificationAllowed(
    allowUnverifiedLocalDevelopment
  );
  authorizeInstructorCourseCreation(actor, undefined, undefined, allowLocal);
  const { institutionId, ...courseInput } = input;
  if (institutionId) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Create institution-associated courses from the institution workspace."
    );
  }
  requireCurriculum(courseInput.curriculum);
  const publishedAt = new Date();
  const course = await createCourse({
    ...courseInput,
    curriculum: normalizeCurriculum(courseInput.curriculum ?? []),
    ownerAccountId: new Types.ObjectId(account.id),
    status: "published",
    publishedAt
  });
  return toManagedCourse(course);
}

async function findEditableCourse(courseId: string): Promise<CourseDocument> {
  if (!isObjectId(courseId)) {
    throw notFound();
  }
  const course = await CourseModel.findById(courseId).exec();
  if (!course) {
    throw notFound();
  }
  return course;
}

export async function updateInstructorCourse(
  account: AuthenticatedUserContext,
  courseId: string,
  input: CourseUpdateRequest,
  allowUnverifiedLocalDevelopment = false
): Promise<ManagedCourse> {
  const course = await findEditableCourse(courseId);
  editableInstructorCourse(course);
  editableCourse(course);
  authorizeInstructorCourseEdit(
    toCourseActor(account),
    {
      ownerAccountId: course.ownerAccountId,
      ...(course.institutionId ? { institutionId: course.institutionId } : {})
    },
    undefined,
    localEmailVerificationAllowed(allowUnverifiedLocalDevelopment)
  );
  course.set({
    ...input,
    ...(input.curriculum
      ? {
          curriculum: normalizeCurriculum(
            input.curriculum,
            course.curriculum ?? []
          )
        }
      : {})
  });
  course.status = "published";
  course.publishedAt ??= new Date();
  course.set("submittedAt", undefined);
  course.set("rejectionReason", undefined);
  await course.save();
  return toManagedCourse(course);
}

export async function publishInstructorCourse(
  account: AuthenticatedUserContext,
  courseId: string,
  allowUnverifiedLocalDevelopment = false,
  now: () => Date = () => new Date()
): Promise<ManagedCourse> {
  const course = await findEditableCourse(courseId);
  editableInstructorCourse(course);
  authorizeInstructorCourseEdit(
    toCourseActor(account),
    { ownerAccountId: course.ownerAccountId },
    undefined,
    localEmailVerificationAllowed(allowUnverifiedLocalDevelopment)
  );
  if (!publishCourseDocument(course, now)) {
    return toManagedCourse(course);
  }
  await course.save();
  return toManagedCourse(course);
}

export async function archiveInstructorCourse(
  account: AuthenticatedUserContext,
  courseId: string,
  allowUnverifiedLocalDevelopment = false
): Promise<ManagedCourse> {
  const course = await findEditableCourse(courseId);
  editableInstructorCourse(course);
  authorizeInstructorCourseEdit(
    toCourseActor(account),
    { ownerAccountId: course.ownerAccountId },
    undefined,
    localEmailVerificationAllowed(allowUnverifiedLocalDevelopment)
  );
  if (course.status !== "published") {
    throw conflict("Only published courses can be unpublished.");
  }
  course.status = "archived";
  await course.save();
  return toManagedCourse(course);
}

function requireInstitutionActor(account: AuthenticatedUserContext): void {
  if (
    (account.status !== "active" &&
      account.status !== "pending_verification") ||
    (account.role !== "institution_admin" && account.role !== "instructor")
  ) {
    throw new HttpError(403, "FORBIDDEN", "Institution course access is required.");
  }
}

function requireCourseInstitution(
  course: CourseDocument,
  institutionId: string
): void {
  if (
    !course.institutionId ||
    course.institutionId.toString().toLowerCase() !== institutionId.toLowerCase()
  ) {
    throw notFound();
  }
}

export async function listInstitutionCourses(
  account: AuthenticatedUserContext,
  institutionId: string
): Promise<ManagedCourse[]> {
  requireInstitutionActor(account);
  if (!isObjectId(institutionId)) {
    throw notFound();
  }
  const courses = await listCoursesByInstitution(
    new Types.ObjectId(institutionId)
  );
  return courses.map(toManagedCourse);
}

export async function createInstitutionCourse(
  account: AuthenticatedUserContext,
  institutionId: string,
  input: CourseCreateRequest
): Promise<ManagedCourse> {
  requireInstitutionActor(account);
  if (!isObjectId(institutionId)) {
    throw notFound();
  }
  if (input.institutionId) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Institution association is determined by the authorized route."
    );
  }
  requireCurriculum(input.curriculum);
  const publishedAt = new Date();
  const course = await createCourse({
    ...input,
    curriculum: normalizeCurriculum(input.curriculum ?? []),
    ownerAccountId: new Types.ObjectId(account.id),
    institutionId: new Types.ObjectId(institutionId),
    status: "published",
    publishedAt
  });
  return toManagedCourse(course);
}

export async function updateInstitutionCourse(
  account: AuthenticatedUserContext,
  institutionId: string,
  courseId: string,
  input: CourseUpdateRequest
): Promise<ManagedCourse> {
  requireInstitutionActor(account);
  if (!isObjectId(institutionId)) {
    throw notFound();
  }
  const course = await findEditableCourse(courseId);
  requireCourseInstitution(course, institutionId);
  editableCourse(course);
  requireCurriculum(input.curriculum ?? course.curriculum ?? []);
  course.set({
    ...input,
    ...(input.curriculum
      ? {
          curriculum: normalizeCurriculum(
            input.curriculum,
            course.curriculum ?? []
          )
        }
      : {})
  });
  course.status = "published";
  course.publishedAt ??= new Date();
  course.set("submittedAt", undefined);
  course.set("rejectionReason", undefined);
  await course.save();
  return toManagedCourse(course);
}

export async function publishInstitutionCourse(
  account: AuthenticatedUserContext,
  institutionId: string,
  courseId: string,
  now: () => Date = () => new Date()
): Promise<ManagedCourse> {
  requireInstitutionActor(account);
  if (!isObjectId(institutionId) || !isObjectId(courseId)) {
    throw notFound();
  }
  const course = await findEditableCourse(courseId);
  requireCourseInstitution(course, institutionId);
  if (!publishCourseDocument(course, now)) {
    return toManagedCourse(course);
  }
  await course.save();
  return toManagedCourse(course);
}
