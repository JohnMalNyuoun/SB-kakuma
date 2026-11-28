import type {
  AccountProfileRecord,
  CourseAnnouncementRecord,
  InstructorAttendanceRecord,
  InstructorOverview,
  InstructorProfileUpdate,
  InstructorStudentRecord
} from "@skillbridge/shared";
import { apiRequest } from "./apiClient";

export function fetchInstructorOverview(
  accessToken: string,
  onUnauthorized: () => void
): Promise<InstructorOverview> {
  return apiRequest<InstructorOverview>("/instructor/overview", {
    accessToken,
    onUnauthorized
  });
}

export function fetchInstructorStudents(
  accessToken: string,
  onUnauthorized: () => void,
  courseId?: string
): Promise<InstructorStudentRecord[]> {
  const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  return apiRequest<InstructorStudentRecord[]>(`/instructor/students${query}`, {
    accessToken,
    onUnauthorized
  });
}

export function fetchInstructorAttendance(
  accessToken: string,
  onUnauthorized: () => void
): Promise<InstructorAttendanceRecord[]> {
  return apiRequest<InstructorAttendanceRecord[]>("/instructor/attendance", {
    accessToken,
    onUnauthorized
  });
}

export function fetchInstructorProfile(
  accessToken: string,
  onUnauthorized: () => void
): Promise<AccountProfileRecord> {
  return apiRequest<AccountProfileRecord>("/profile/me", {
    accessToken,
    onUnauthorized
  });
}

export function updateInstructorProfile(
  input: InstructorProfileUpdate,
  accessToken: string,
  onUnauthorized: () => void
): Promise<AccountProfileRecord> {
  return apiRequest<AccountProfileRecord>("/profile/me", {
    method: "PATCH",
    accessToken,
    onUnauthorized,
    body: JSON.stringify(input)
  });
}

export function fetchCourseAnnouncements(
  courseId: string,
  accessToken: string,
  onUnauthorized: () => void
): Promise<CourseAnnouncementRecord[]> {
  return apiRequest<CourseAnnouncementRecord[]>(
    `/courses/mine/${encodeURIComponent(courseId)}/announcements`,
    { accessToken, onUnauthorized }
  );
}
