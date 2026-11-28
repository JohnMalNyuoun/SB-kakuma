import type {
  ApiSuccessResponse,
  CourseCreateRequest,
  CourseUpdateRequest,
  ManagedCourse
} from "@skillbridge/shared";
import type { Request, RequestHandler, Response } from "express";
import type { AuthenticatedUserContext } from "../../../middleware/authentication.js";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import { getAuthenticatedUser } from "../../authorization/policies/identity-authorization.js";
import {
  courseCreateSchema,
  courseUpdateSchema
} from "../validators/course.schema.js";

type ListCourses = (
  account: AuthenticatedUserContext,
  institutionId?: string
) => Promise<ManagedCourse[]>;
type CreateCourse = (
  account: AuthenticatedUserContext,
  input: CourseCreateRequest,
  institutionId?: string
) => Promise<ManagedCourse>;
type UpdateCourse = (
  account: AuthenticatedUserContext,
  courseId: string,
  input: CourseUpdateRequest,
  institutionId?: string
) => Promise<ManagedCourse>;
type InstructorCourseAction = (
  account: AuthenticatedUserContext,
  courseId: string
) => Promise<ManagedCourse>;
type InstitutionCourseAction = (
  account: AuthenticatedUserContext,
  institutionId: string,
  courseId: string
) => Promise<ManagedCourse>;

function response<T>(
  res: Response,
  data: T
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    meta: createApiMeta(res)
  };
}

function authenticatedAccount(request: Request): AuthenticatedUserContext {
  const account = getAuthenticatedUser(request);
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function parameter(request: Request, name: string): string {
  const value = request.params[name];
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }
  return value;
}

function parseCreateRequest(request: Request): CourseCreateRequest {
  const parsed = courseCreateSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Course details are invalid."
    );
  }
  return parsed.data;
}

function parseUpdateRequest(request: Request): CourseUpdateRequest {
  const parsed = courseUpdateSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Course changes are invalid."
    );
  }
  return parsed.data;
}

export function createMyCoursesController(
  list: ListCourses
): RequestHandler {
  return async (request, res) => {
    res.status(200).json(response(res, await list(authenticatedAccount(request))));
  };
}

export function createInstructorCourseController(
  create: CreateCourse
): RequestHandler {
  return async (request, res) => {
    const course = await create(
      authenticatedAccount(request),
      parseCreateRequest(request)
    );
    res.status(201).json(response(res, course));
  };
}

export function createInstructorCourseUpdateController(
  update: UpdateCourse
): RequestHandler {
  return async (request, res) => {
    const course = await update(
      authenticatedAccount(request),
      parameter(request, "courseId"),
      parseUpdateRequest(request)
    );
    res.status(200).json(response(res, course));
  };
}

export function createInstructorCourseActionController(
  action: InstructorCourseAction
): RequestHandler {
  return async (request, res) => {
    const course = await action(
      authenticatedAccount(request),
      parameter(request, "courseId")
    );
    res.status(200).json(response(res, course));
  };
}

export function createInstitutionCoursesController(
  list: ListCourses
): RequestHandler {
  return async (request, res) => {
    const institutionId = parameter(request, "institutionId");
    res.status(200).json(
      response(res, await list(authenticatedAccount(request), institutionId))
    );
  };
}

export function createInstitutionCourseController(
  create: CreateCourse
): RequestHandler {
  return async (request, res) => {
    const institutionId = parameter(request, "institutionId");
    const course = await create(
      authenticatedAccount(request),
      parseCreateRequest(request),
      institutionId
    );
    res.status(201).json(response(res, course));
  };
}

export function createInstitutionCourseUpdateController(
  update: UpdateCourse
): RequestHandler {
  return async (request, res) => {
    const course = await update(
      authenticatedAccount(request),
      parameter(request, "courseId"),
      parseUpdateRequest(request),
      parameter(request, "institutionId")
    );
    res.status(200).json(response(res, course));
  };
}

export function createInstitutionCourseActionController(
  action: InstitutionCourseAction
): RequestHandler {
  return async (request, res) => {
    const course = await action(
      authenticatedAccount(request),
      parameter(request, "institutionId"),
      parameter(request, "courseId")
    );
    res.status(200).json(response(res, course));
  };
}

