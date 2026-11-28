import type {
  AdminActivityQuery,
  AdminActivityRecord,
  AdminApplicationDetail,
  AdminApplicationListRecord,
  AdminApplicationQuery,
  AdminCourseDetail,
  AdminCourseQuery,
  AdminCourseRecord,
  AdminCourseReviewRequest,
  AdminDashboardData,
  AdminInstitutionDetail,
  AdminInstitutionMembershipQuery,
  AdminInstitutionQuery,
  AdminInstitutionRecord,
  AdminInstitutionStatusChangeRequest,
  AdminMembershipPermissionsRequest,
  AdminSettingsRecord,
  AdminSettingsUpdateRequest,
  AdminStatusChangeRequest,
  AdminUserQuery,
  AdminUserRecord,
  ApplicationDecisionRequest,
  ApplicationStatusRecord,
  PaginatedResponse
} from "@skillbridge/shared";
import { apiRequest } from "./apiClient";

export interface AdminRequestContext {
  accessToken: string;
  onUnauthorized: () => void;
}

function queryString(query: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

function get<T>(path: string, context: AdminRequestContext): Promise<T> {
  return apiRequest<T>(path, {
    accessToken: context.accessToken,
    onUnauthorized: context.onUnauthorized
  });
}

function send<T>(
  path: string,
  method: "POST" | "PATCH",
  body: unknown,
  context: AdminRequestContext
): Promise<T> {
  return apiRequest<T>(path, {
    method,
    accessToken: context.accessToken,
    onUnauthorized: context.onUnauthorized,
    body: JSON.stringify(body)
  });
}

export function getAdminDashboard(
  context: AdminRequestContext
): Promise<AdminDashboardData> {
  return get("/admin/dashboard", context);
}

export function listAdminApplications(
  query: AdminApplicationQuery,
  context: AdminRequestContext
): Promise<PaginatedResponse<AdminApplicationListRecord>> {
  return get(`/admin/applications${queryString(query)}`, context);
}

export function getAdminApplication(
  id: string,
  context: AdminRequestContext
): Promise<AdminApplicationDetail> {
  return get(`/admin/applications/${id}`, context);
}

export function decideAdminApplication(
  id: string,
  input: ApplicationDecisionRequest,
  context: AdminRequestContext
): Promise<{ application: ApplicationStatusRecord }> {
  return send(`/admin/applications/${id}/decision`, "POST", input, context);
}

export function listAdminCourses(
  query: AdminCourseQuery,
  context: AdminRequestContext
): Promise<PaginatedResponse<AdminCourseRecord>> {
  return get(`/admin/courses${queryString(query)}`, context);
}

export function getAdminCourse(
  id: string,
  context: AdminRequestContext
): Promise<AdminCourseDetail> {
  return get(`/admin/courses/${id}`, context);
}

export function reviewAdminCourse(
  id: string,
  input: AdminCourseReviewRequest,
  context: AdminRequestContext
): Promise<AdminCourseDetail> {
  return send(`/admin/courses/${id}/review`, "POST", input, context);
}

export function listAdminUsers(
  query: AdminUserQuery,
  context: AdminRequestContext
): Promise<PaginatedResponse<AdminUserRecord>> {
  return get(`/admin/users${queryString(query)}`, context);
}

export function changeAdminUserStatus(
  id: string,
  input: AdminStatusChangeRequest,
  context: AdminRequestContext
): Promise<AdminUserRecord> {
  return send(`/admin/users/${id}/status`, "PATCH", input, context);
}

export function listAdminInstitutions(
  query: AdminInstitutionQuery,
  context: AdminRequestContext
): Promise<PaginatedResponse<AdminInstitutionRecord>> {
  return get(`/admin/institutions${queryString(query)}`, context);
}

export function getAdminInstitution(
  id: string,
  context: AdminRequestContext,
  query: AdminInstitutionMembershipQuery = { page: 1, pageSize: 20 }
): Promise<AdminInstitutionDetail> {
  return get(`/admin/institutions/${id}${queryString(query)}`, context);
}

export function changeAdminInstitutionStatus(
  id: string,
  input: AdminInstitutionStatusChangeRequest,
  context: AdminRequestContext
): Promise<AdminInstitutionDetail> {
  return send(`/admin/institutions/${id}/status`, "PATCH", input, context);
}

export function changeInstitutionMembershipPermissions(
  institutionId: string,
  membershipId: string,
  input: AdminMembershipPermissionsRequest,
  context: AdminRequestContext
): Promise<AdminInstitutionDetail> {
  return send(
    `/admin/institutions/${institutionId}/members/${membershipId}/permissions`,
    "PATCH",
    input,
    context
  );
}

export function listAdminActivity(
  query: AdminActivityQuery,
  context: AdminRequestContext
): Promise<PaginatedResponse<AdminActivityRecord>> {
  return get(`/admin/activity${queryString(query)}`, context);
}

export function getAdminSettings(
  context: AdminRequestContext
): Promise<AdminSettingsRecord> {
  return get("/admin/settings", context);
}

export function updateAdminSettings(
  input: AdminSettingsUpdateRequest,
  context: AdminRequestContext
): Promise<AdminSettingsRecord> {
  return send("/admin/settings", "PATCH", input, context);
}
