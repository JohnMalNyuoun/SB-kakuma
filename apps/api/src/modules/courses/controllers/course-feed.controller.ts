import type {
  ApiSuccessResponse,
  CourseFeedQuery,
  PaginatedResponse,
  PublicCourse
} from "@skillbridge/shared";
import type { RequestHandler } from "express";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import {
  getPublicCourse,
  listPublicCourses
} from "../services/course-feed.service.js";
import {
  courseFeedQuerySchema,
  courseIdSchema
} from "../validators/course-feed.schema.js";

function courseResponse<T>(
  response: Parameters<RequestHandler>[1],
  data: T
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    meta: createApiMeta(response)
  };
}

export function createCourseFeedController(
  list: (query: CourseFeedQuery) => Promise<PaginatedResponse<PublicCourse>> =
    listPublicCourses
): RequestHandler {
  return async (request, response) => {
    const parsed = courseFeedQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Course feed query is invalid."
      );
    }

    response.status(200).json(courseResponse(response, await list(parsed.data)));
  };
}

export function createPublicCourseDetailsController(
  find: (courseId: string) => Promise<PublicCourse | null> = getPublicCourse
): RequestHandler {
  return async (request, response) => {
    const courseId =
      typeof request.params.courseId === "string"
        ? request.params.courseId
        : "";
    if (!courseIdSchema.safeParse(courseId).success) {
      throw new HttpError(404, "NOT_FOUND", "Course was not found.");
    }

    const course = await find(courseId);
    if (!course) {
      throw new HttpError(404, "NOT_FOUND", "Course was not found.");
    }

    response.status(200).json(courseResponse(response, course));
  };
}
