import type {
  CourseFeedQuery,
  CourseCreateRequest,
  CourseStatus
} from "@skillbridge/shared";
import type { FilterQuery, Types } from "mongoose";
import {
  CourseModel,
  type Course,
  type CourseDocument
} from "../models/course.model.js";

const COURSE_FEED_QUERY_TIMEOUT_MS = 3000;

export interface CreateCourseRecord
  extends Omit<CourseCreateRequest, "institutionId"> {
  ownerAccountId: Types.ObjectId;
  institutionId?: Types.ObjectId;
  status?: CourseStatus;
  publishedAt?: Date;
}

export type PublishedCourseRecord = Pick<
  Course,
  | "title"
  | "description"
  | "learningObjectives"
  | "category"
  | "level"
  | "language"
  | "learningMode"
> & {
  _id: Types.ObjectId;
  publishedAt?: Date | undefined;
};

export interface PublishedCoursePage {
  courses: PublishedCourseRecord[];
  totalItems: number;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPublishedCourseFilter(
  query: CourseFeedQuery
): FilterQuery<Course> {
  const filter: FilterQuery<Course> = { status: "published" };

  if (query.category) {
    filter.category = new RegExp(`^${escapeRegex(query.category)}$`, "i");
  }
  if (query.learningMode) {
    filter.learningMode = query.learningMode;
  }
  if (query.level) {
    filter.level = new RegExp(`^${escapeRegex(query.level)}$`, "i");
  }
  if (query.search) {
    const searchPattern = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { title: searchPattern },
      { description: searchPattern },
      { learningObjectives: searchPattern }
    ];
  }

  return filter;
}

export async function createCourse(
  input: CreateCourseRecord
): Promise<CourseDocument> {
  return CourseModel.create(input);
}

export async function findCourseById(
  courseId: Types.ObjectId
): Promise<CourseDocument | null> {
  return CourseModel.findById(courseId).exec();
}

export async function listPublishedCourses(
  query: CourseFeedQuery
): Promise<PublishedCoursePage> {
  const filter = buildPublishedCourseFilter(query);
  const skip = (query.page - 1) * query.pageSize;
  const [courses, totalItems] = await Promise.all([
    CourseModel.find(filter)
      .select(
        "title description learningObjectives category level language learningMode publishedAt"
      )
      .sort({ publishedAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .maxTimeMS(COURSE_FEED_QUERY_TIMEOUT_MS)
      .lean<PublishedCourseRecord[]>()
      .exec(),
    CourseModel.countDocuments(filter)
      .maxTimeMS(COURSE_FEED_QUERY_TIMEOUT_MS)
      .exec()
  ]);

  return { courses, totalItems };
}

export async function findPublishedCourseById(
  courseId: Types.ObjectId
): Promise<PublishedCourseRecord | null> {
  return CourseModel.findOne({ _id: courseId, status: "published" })
    .select(
      "title description learningObjectives category level language learningMode publishedAt"
    )
    .lean<PublishedCourseRecord>()
    .exec();
}

export async function listCoursesByOwner(
  ownerAccountId: Types.ObjectId,
  status?: CourseStatus
): Promise<CourseDocument[]> {
  const filter: FilterQuery<Course> = {
    ownerAccountId,
    institutionId: { $exists: false }
  };

  if (status !== undefined) {
    filter.status = status;
  }

  return CourseModel.find(filter)
    .sort({ updatedAt: -1 })
    .limit(100)
    .exec();
}

export async function listCoursesByInstitution(
  institutionId: Types.ObjectId,
  status?: CourseStatus
): Promise<CourseDocument[]> {
  const filter: {
    institutionId: Types.ObjectId;
    status?: CourseStatus;
  } = { institutionId };

  if (status !== undefined) {
    filter.status = status;
  }

  return CourseModel.find(filter)
    .sort({ updatedAt: -1 })
    .limit(100)
    .exec();
}
