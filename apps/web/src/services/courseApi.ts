import type {
  CourseFeedQuery,
  PaginatedResponse,
  PublicCourse
} from "@skillbridge/shared";
import { apiRequest } from "./apiClient";

function buildCourseQuery(query: CourseFeedQuery): string {
  const params = new URLSearchParams();
  if (query.search) {
    params.set("search", query.search);
  }
  if (query.category) {
    params.set("category", query.category);
  }
  if (query.learningMode) {
    params.set("learningMode", query.learningMode);
  }
  if (query.level) {
    params.set("level", query.level);
  }
  params.set("page", String(query.page));
  params.set("pageSize", String(query.pageSize));
  return params.toString();
}

export function fetchPublicCourses(
  query: CourseFeedQuery,
  accessToken: string,
  onUnauthorized: () => void,
  signal?: AbortSignal
): Promise<PaginatedResponse<PublicCourse>> {
  return apiRequest<PaginatedResponse<PublicCourse>>(
    `/courses?${buildCourseQuery(query)}`,
    { accessToken, onUnauthorized, signal }
  );
}

export function fetchPublicCourse(
  courseId: string,
  accessToken: string,
  onUnauthorized: () => void,
  signal?: AbortSignal
): Promise<PublicCourse> {
  return apiRequest<PublicCourse>(
    `/courses/${encodeURIComponent(courseId)}`,
    { accessToken, onUnauthorized, signal }
  );
}
