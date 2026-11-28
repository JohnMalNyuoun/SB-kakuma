import type {
  CourseCreateRequest,
  CourseEnrollmentRecord,
  CourseUpdateRequest,
  InstitutionWorkspaceRecord,
  ManagedCourse
} from "@skillbridge/shared";
import { apiRequest } from "./apiClient";

export function fetchMyEnrollments(
  accessToken: string,
  onUnauthorized: () => void
): Promise<CourseEnrollmentRecord[]> {
  return apiRequest<CourseEnrollmentRecord[]>("/enrollments/me", {
    accessToken,
    onUnauthorized
  });
}

export function enrollInCourse(
  courseId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<CourseEnrollmentRecord> {
  return apiRequest<CourseEnrollmentRecord>("/enrollments", {
    method: "POST",
    accessToken,
    onUnauthorized,
    body: JSON.stringify({ courseId })
  });
}

export function saveEnrollmentProgress(
  enrollmentId: string,
  completedObjectives: number[],
  accessToken: string,
  onUnauthorized: () => void
): Promise<CourseEnrollmentRecord> {
  return apiRequest<CourseEnrollmentRecord>(
    `/enrollments/${encodeURIComponent(enrollmentId)}/progress`,
    {
      method: "PATCH",
      accessToken,
      onUnauthorized,
      body: JSON.stringify({ completedObjectives })
    }
  );
}

export function fetchMyManagedCourses(
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse[]> {
  return apiRequest<ManagedCourse[]>("/courses/mine", {
    accessToken,
    onUnauthorized
  });
}

export function createManagedCourse(
  input: CourseCreateRequest,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>("/courses/mine", {
    method: "POST",
    accessToken,
    onUnauthorized,
    body: JSON.stringify(input)
  });
}

export function updateManagedCourse(
  courseId: string,
  input: CourseUpdateRequest,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>(
    `/courses/mine/${encodeURIComponent(courseId)}`,
    {
      method: "PATCH",
      accessToken,
      onUnauthorized,
      body: JSON.stringify(input)
    }
  );
}

export function publishManagedCourse(
  courseId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>(
    `/courses/mine/${encodeURIComponent(courseId)}/publish`,
    { method: "POST", accessToken, onUnauthorized }
  );
}

export function archiveManagedCourse(
  courseId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>(
    `/courses/mine/${encodeURIComponent(courseId)}/archive`,
    { method: "POST", accessToken, onUnauthorized }
  );
}

export function fetchMyInstitutions(
  accessToken: string,
  onUnauthorized: () => void
): Promise<InstitutionWorkspaceRecord[]> {
  return apiRequest<InstitutionWorkspaceRecord[]>("/institutions/me", {
    accessToken,
    onUnauthorized
  });
}

export function fetchInstitutionCourses(
  institutionId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse[]> {
  return apiRequest<ManagedCourse[]>(
    `/courses/institutions/${encodeURIComponent(institutionId)}/courses`,
    { accessToken, onUnauthorized }
  );
}

export function createInstitutionCourse(
  institutionId: string,
  input: CourseCreateRequest,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>(
    `/courses/institutions/${encodeURIComponent(institutionId)}/courses`,
    {
      method: "POST",
      accessToken,
      onUnauthorized,
      body: JSON.stringify(input)
    }
  );
}

export function updateInstitutionCourse(
  institutionId: string,
  courseId: string,
  input: CourseUpdateRequest,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>(
    `/courses/institutions/${encodeURIComponent(institutionId)}/courses/${encodeURIComponent(courseId)}`,
    {
      method: "PATCH",
      accessToken,
      onUnauthorized,
      body: JSON.stringify(input)
    }
  );
}

export function publishInstitutionCourse(
  institutionId: string,
  courseId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<ManagedCourse> {
  return apiRequest<ManagedCourse>(
    `/courses/institutions/${encodeURIComponent(institutionId)}/courses/${encodeURIComponent(courseId)}/publish`,
    { method: "POST", accessToken, onUnauthorized }
  );
}

export function publishCourseAnnouncement(
  courseId: string,
  title: string,
  message: string,
  accessToken: string,
  onUnauthorized: () => void,
  institutionId?: string
): Promise<{ recipientCount: number }> {
  const path = institutionId
    ? `/courses/institutions/${encodeURIComponent(institutionId)}/courses/${encodeURIComponent(courseId)}/announcements`
    : `/courses/mine/${encodeURIComponent(courseId)}/announcements`;
  return apiRequest<{ recipientCount: number }>(path, {
    method: "POST",
    accessToken,
    onUnauthorized,
    body: JSON.stringify({ title, message })
  });
}