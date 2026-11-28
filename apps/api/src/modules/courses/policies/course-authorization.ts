import type {
  InstitutionScopedPermission,
  LoginAccount
} from "@skillbridge/shared";
import type { Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import type {
  InstitutionAuthorizationContext
} from "../../membership/repositories/institution-authorization.repository.js";

export type CourseActor = Pick<LoginAccount, "id" | "role" | "status"> & {
  emailVerifiedAt: unknown;
};

type AccountId = string | Types.ObjectId;

export interface InstitutionAuthorizationEvidence {
  accountId: string;
  institutionId: string;
  context: InstitutionAuthorizationContext | null;
}

export interface CourseAuthorizationTarget {
  ownerAccountId: AccountId;
  institutionId?: AccountId | undefined;
}

function unauthorized(): HttpError {
  return new HttpError(401, "UNAUTHORIZED", "Authentication is required.");
}

function forbidden(): HttpError {
  return new HttpError(403, "FORBIDDEN", "Access is forbidden.");
}

function notFound(): HttpError {
  return new HttpError(404, "NOT_FOUND", "Course was not found.");
}

function normalizedId(value: AccountId): string {
  return (typeof value === "string" ? value : value.toString()).toLowerCase();
}

function requireActiveRole(
  actor: CourseActor | undefined,
  role: "instructor" | "platform_admin"
): asserts actor is CourseActor {
  if (!actor) {
    throw unauthorized();
  }

  if (role === "instructor") {
    if (
      actor.status !== "active" &&
      actor.status !== "pending_verification"
    ) {
      throw unauthorized();
    }
  } else if (actor.status !== "active") {
    throw unauthorized();
  }

  if (actor.status !== "active" && actor.status !== "pending_verification") {
    throw unauthorized();
  }

  if (actor.role !== role) {
    throw forbidden();
  }
}

function requireInstitutionPermission(
  actor: CourseActor,
  institutionId: AccountId | undefined,
  permission: InstitutionScopedPermission,
  evidence: InstitutionAuthorizationEvidence | undefined
): void {
  if (!institutionId) {
    return;
  }

  const context = evidence?.context;
  if (
    !evidence ||
    normalizedId(evidence.accountId) !== normalizedId(actor.id) ||
    normalizedId(evidence.institutionId) !== normalizedId(institutionId) ||
    !context ||
    context.institutionStatus !== "approved" ||
    context.membershipStatus !== "active" ||
    !context.permissions.includes(permission)
  ) {
    throw forbidden();
  }
}

function requireCourseOwnership(
  actor: CourseActor,
  ownerAccountId: AccountId
): void {
  if (normalizedId(actor.id) !== normalizedId(ownerAccountId)) {
    throw notFound();
  }
}

export function authorizeInstructorCourseCreation(
  actor: CourseActor | undefined,
  institutionId?: string,
  evidence?: InstitutionAuthorizationEvidence,
  _allowUnverifiedLocalDevelopment = false
): void {
  requireActiveRole(actor, "instructor");
  requireInstitutionPermission(
    actor,
    institutionId,
    "course.create",
    evidence
  );
}

export function authorizeInstructorCourseEdit(
  actor: CourseActor | undefined,
  course: CourseAuthorizationTarget,
  evidence?: InstitutionAuthorizationEvidence,
  _allowUnverifiedLocalDevelopment = false
): void {
  requireActiveRole(actor, "instructor");
  requireCourseOwnership(actor, course.ownerAccountId);
  requireInstitutionPermission(
    actor,
    course.institutionId,
    "course.edit",
    evidence
  );
}

export function authorizePlatformAdministratorCourseAction(
  actor: CourseActor | undefined,
  courseOwnerAccountId: AccountId,
  _allowUnverifiedLocalDevelopment = false
): void {
  requireActiveRole(actor, "platform_admin");
  if (normalizedId(actor.id) === normalizedId(courseOwnerAccountId)) {
    throw forbidden();
  }
}
