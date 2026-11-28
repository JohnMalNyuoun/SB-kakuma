import type { CourseAnnouncementRecord } from "@skillbridge/shared";
import type { Request, RequestHandler } from "express";
import { z } from "zod";
import type { AuthenticatedUserContext } from "../../../middleware/authentication.js";
import { HttpError } from "../../../middleware/errors.js";
import { createApiMeta } from "../../../utils/apiResponse.js";
import { getAuthenticatedUser } from "../../authorization/policies/identity-authorization.js";

const announcementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  message: z.string().trim().min(1).max(2000)
}).strict();

function authenticatedAccount(request: Request): AuthenticatedUserContext {
  const account = getAuthenticatedUser(request);
  if (!account) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return account;
}

function courseId(request: Request): string {
  const value = request.params.courseId;
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }
  return value;
}

export function createCourseAnnouncementController(
  publish: (
    accountId: string,
    courseId: string,
    title: string,
    message: string,
    institutionId?: string
  ) => Promise<number>,
  institutionId?: (request: Request) => string | undefined
): RequestHandler {
  return async (request, response) => {
    const parsed = announcementSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Announcement details are invalid."
      );
    }

    const recipientCount = await publish(
      authenticatedAccount(request).id,
      courseId(request),
      parsed.data.title,
      parsed.data.message,
      institutionId?.(request)
    );
    response.status(201).json({
      success: true,
      data: { recipientCount },
      meta: createApiMeta(response)
    });
  };
}

export function createCourseAnnouncementListController(
  list: (
    accountId: string,
    courseId: string
  ) => Promise<CourseAnnouncementRecord[]>
): RequestHandler {
  return async (request, response) => {
    response.status(200).json({
      success: true,
      data: await list(authenticatedAccount(request).id, courseId(request)),
      meta: createApiMeta(response)
    });
  };
}
