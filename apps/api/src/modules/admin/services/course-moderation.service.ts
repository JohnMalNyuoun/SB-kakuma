import type {
  AdminCourseDetail,
  AdminCourseReviewRequest
} from "@skillbridge/shared";
import mongoose, { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import type { AuthenticatedUserContext } from "../../../middleware/authentication.js";
import { CourseModel } from "../../courses/models/course.model.js";
import { authorizePlatformAdministratorCourseAction } from "../../courses/policies/course-authorization.js";
import {
  appendCourseReviewEvent,
  findLatestCourseSubmissionEvent
} from "../../courses/repositories/course-review-event.repository.js";
import { appendAdminAuditEvent } from "./admin-audit.service.js";
import { getAdminCourse } from "./admin-query.service.js";

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Course was not found.");
}

function conflict(message: string): HttpError {
  return new HttpError(409, "CONFLICT", message);
}

async function updateCourseStatus(
  courseId: Types.ObjectId,
  previousStatus: "submitted" | "under_review" | "published",
  newStatus: "under_review" | "published" | "rejected" | "archived",
  occurredAt: Date,
  session: mongoose.ClientSession,
  rejectionReason?: string
): Promise<void> {
  const update: {
    $set: Record<string, unknown>;
    $unset?: Record<string, 1>;
  } = {
    $set: { status: newStatus }
  };
  if (newStatus === "published") {
    update.$set.publishedAt = occurredAt;
    update.$unset = { rejectionReason: 1 };
  } else if (newStatus === "rejected") {
    update.$set.rejectionReason = rejectionReason;
    update.$unset = { publishedAt: 1 };
  } else if (newStatus === "under_review") {
    update.$unset = { rejectionReason: 1 };
  }

  const result = await CourseModel.updateOne(
    { _id: courseId, status: previousStatus },
    update,
    { session, runValidators: true }
  ).exec();
  if (result.modifiedCount !== 1) {
    throw conflict("The course status changed before the review was saved.");
  }
}

export async function reviewAdminCourse(
  courseId: string,
  actor: AuthenticatedUserContext,
  input: AdminCourseReviewRequest,
  allowUnverifiedLocalDevelopment = false,
  now: () => Date = () => new Date()
): Promise<AdminCourseDetail> {
  if (!/^[a-f\d]{24}$/i.test(courseId)) {
    throw notFound();
  }
  const localBypassAllowed =
    allowUnverifiedLocalDevelopment &&
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS === "true";
  const courseObjectId = new Types.ObjectId(courseId);
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const course = await CourseModel.findById(courseObjectId)
        .select("_id ownerAccountId status")
        .session(session)
        .exec();
      if (!course) {
        throw notFound();
      }

      authorizePlatformAdministratorCourseAction(
        {
          id: actor.id,
          role: actor.role,
          status: actor.status,
          emailVerifiedAt: actor.emailVerifiedAt
        },
        course.ownerAccountId,
        localBypassAllowed
      );

      const occurredAt = now();
      const submissionEvent = await findLatestCourseSubmissionEvent(
        courseObjectId,
        session
      );
      if (!submissionEvent) {
        throw conflict("The course has no recorded submission to review.");
      }

      if (input.action === "archive") {
        if (course.status !== "published") {
          throw conflict("Only published courses can be archived.");
        }
        await updateCourseStatus(
          courseObjectId,
          "published",
          "archived",
          occurredAt,
          session
        );
        await appendCourseReviewEvent(
          {
            courseId: courseObjectId,
            actorAccountId: new Types.ObjectId(actor.id),
            eventType: "archived",
            previousStatus: "published",
            newStatus: "archived",
            occurredAt,
            submissionEventId: submissionEvent._id
          },
          session
        );
        await appendAdminAuditEvent(
          {
            actorAccountId: new Types.ObjectId(actor.id),
            action: "course.archived",
            targetType: "course",
            targetId: courseId,
            occurredAt,
            reason: input.reason
          },
          session
        );
        return;
      }

      if (course.status !== "submitted" && course.status !== "under_review") {
        throw conflict("Only submitted courses can be published or rejected.");
      }

      if (course.status === "submitted") {
        await updateCourseStatus(
          courseObjectId,
          "submitted",
          "under_review",
          occurredAt,
          session
        );
        await appendCourseReviewEvent(
          {
            courseId: courseObjectId,
            actorAccountId: new Types.ObjectId(actor.id),
            eventType: "review_started",
            previousStatus: "submitted",
            newStatus: "under_review",
            occurredAt,
            submissionEventId: submissionEvent._id
          },
          session
        );
      }

      if (input.action === "publish") {
        await updateCourseStatus(
          courseObjectId,
          "under_review",
          "published",
          occurredAt,
          session
        );
        await appendCourseReviewEvent(
          {
            courseId: courseObjectId,
            actorAccountId: new Types.ObjectId(actor.id),
            eventType: "published",
            previousStatus: "under_review",
            newStatus: "published",
            occurredAt,
            submissionEventId: submissionEvent._id
          },
          session
        );
        await appendAdminAuditEvent(
          {
            actorAccountId: new Types.ObjectId(actor.id),
            action: "course.published",
            targetType: "course",
            targetId: courseId,
            occurredAt
          },
          session
        );
        return;
      }

      const rejectionReason = input.rejectionReason.trim();
      await updateCourseStatus(
        courseObjectId,
        "under_review",
        "rejected",
        occurredAt,
        session,
        rejectionReason
      );
      await appendCourseReviewEvent(
        {
          courseId: courseObjectId,
          actorAccountId: new Types.ObjectId(actor.id),
          eventType: "rejected",
          previousStatus: "under_review",
          newStatus: "rejected",
          occurredAt,
          rejectionReason,
          submissionEventId: submissionEvent._id
        },
        session
      );
      await appendAdminAuditEvent(
        {
          actorAccountId: new Types.ObjectId(actor.id),
          action: "course.rejected",
          targetType: "course",
          targetId: courseId,
          occurredAt,
          reason: rejectionReason
        },
        session
      );
    });
  } finally {
    await session.endSession();
  }
  return getAdminCourse(courseId);
}
