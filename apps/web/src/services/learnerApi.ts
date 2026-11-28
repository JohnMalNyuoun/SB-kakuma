import type {
  AttendanceCheckInRequest,
  AttendanceCheckInResult,
  CertificateRecord,
  CourseEnrollmentRecord,
  CurrentUserAccount,
  LessonCompletionResult,
  PhysicalClassCreateRequest,
  PhysicalClassCreateResult,
  PhysicalClassRecord,
  StudentNotificationPage,
  StudentNotificationRecord
} from "@skillbridge/shared";
import { apiRequest } from "./apiClient";

export function completeLesson(
  enrollmentId: string,
  lessonId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<LessonCompletionResult> {
  return apiRequest<LessonCompletionResult>(
    `/enrollments/${encodeURIComponent(enrollmentId)}/lessons/${encodeURIComponent(lessonId)}/complete`,
    { method: "POST", accessToken, onUnauthorized }
  );
}

export function fetchPhysicalClasses(
  accessToken: string,
  onUnauthorized: () => void
): Promise<PhysicalClassRecord[]> {
  return apiRequest<PhysicalClassRecord[]>("/physical-classes/me", {
    accessToken,
    onUnauthorized
  });
}

export function fetchTeachingPhysicalClasses(
  accessToken: string,
  onUnauthorized: () => void
): Promise<PhysicalClassRecord[]> {
  return apiRequest<PhysicalClassRecord[]>("/physical-classes/teaching/me", {
    accessToken,
    onUnauthorized
  });
}

export function createPhysicalClass(
  input: PhysicalClassCreateRequest,
  accessToken: string,
  onUnauthorized: () => void
): Promise<PhysicalClassCreateResult> {
  return apiRequest<PhysicalClassCreateResult>("/physical-classes", {
    method: "POST",
    accessToken,
    onUnauthorized,
    body: JSON.stringify(input)
  });
}

export function checkInToPhysicalClass(
  input: AttendanceCheckInRequest,
  accessToken: string,
  onUnauthorized: () => void
): Promise<AttendanceCheckInResult> {
  return apiRequest<AttendanceCheckInResult>("/physical-classes/check-in", {
    method: "POST",
    accessToken,
    onUnauthorized,
    body: JSON.stringify(input)
  });
}

export function fetchCertificates(
  accessToken: string,
  onUnauthorized: () => void
): Promise<CertificateRecord[]> {
  return apiRequest<CertificateRecord[]>("/certificates/me", {
    accessToken,
    onUnauthorized
  });
}

export function verifyCertificate(
  verificationId: string
): Promise<CertificateRecord> {
  return apiRequest<CertificateRecord>(
    `/certificates/verify/${encodeURIComponent(verificationId)}`
  );
}

export function fetchNotifications(
  accessToken: string,
  onUnauthorized: () => void
): Promise<StudentNotificationPage> {
  return apiRequest<StudentNotificationPage>("/notifications/me", {
    accessToken,
    onUnauthorized
  });
}

export function markNotificationRead(
  notificationId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<StudentNotificationRecord> {
  return apiRequest<StudentNotificationRecord>(
    `/notifications/me/${encodeURIComponent(notificationId)}/read`,
    { method: "PATCH", accessToken, onUnauthorized }
  );
}

export function markAllNotificationsRead(
  accessToken: string,
  onUnauthorized: () => void
): Promise<{ updated: boolean }> {
  return apiRequest<{ updated: boolean }>("/notifications/me/read-all", {
    method: "POST",
    accessToken,
    onUnauthorized
  });
}

export function updateLearnerProfile(
  fullName: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<CurrentUserAccount> {
  return apiRequest<CurrentUserAccount>("/profile/me", {
    method: "PATCH",
    accessToken,
    onUnauthorized,
    body: JSON.stringify({ fullName })
  });
}

export function changeLearnerPassword(
  currentPassword: string,
  newPassword: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<{ changed: boolean }> {
  return apiRequest<{ changed: boolean }>("/profile/password", {
    method: "POST",
    accessToken,
    onUnauthorized,
    body: JSON.stringify({ currentPassword, newPassword })
  });
}

export type { CourseEnrollmentRecord };
