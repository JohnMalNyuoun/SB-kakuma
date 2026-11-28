import { Types } from "mongoose";
import type {
  CourseFeedQuery,
  PaginatedResponse,
  PublicCourse
} from "@skillbridge/shared";
import {
  findPublishedCourseById,
  listPublishedCourses,
  type PublishedCourseRecord
} from "../repositories/course.repository.js";

function toPublicCourse(course: PublishedCourseRecord): PublicCourse {
  return {
    id: course._id.toString(),
    title: course.title,
    description: course.description,
    learningObjectives: course.learningObjectives,
    category: course.category,
    level: course.level,
    language: course.language,
    learningMode: course.learningMode,
    publishedAt:
      course.publishedAt instanceof Date
        ? course.publishedAt.toISOString()
        : null
  };
}

export async function listPublicCourses(
  query: CourseFeedQuery
): Promise<PaginatedResponse<PublicCourse>> {
  const { courses, totalItems } = await listPublishedCourses(query);
  const totalPages = Math.ceil(totalItems / query.pageSize);

  return {
    items: courses.map(toPublicCourse),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && totalPages > 0
    }
  };
}

export async function getPublicCourse(
  courseId: string
): Promise<PublicCourse | null> {
  const course = await findPublishedCourseById(new Types.ObjectId(courseId));
  return course ? toPublicCourse(course) : null;
}
