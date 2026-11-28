import type {
  AccountRole,
  AccountStatus
} from "@skillbridge/shared";
import type { AuthenticatedUserContext } from "../../../src/middleware/authentication.js";
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { HttpError } from "../../../src/middleware/errors.js";
import type { InstitutionAuthorizationContext } from "../../../src/modules/membership/repositories/institution-authorization.repository.js";
import {
  authorizeInstructorCourseCreation,
  authorizeInstructorCourseEdit,
  authorizePlatformAdministratorCourseAction,
  type CourseActor,
  type InstitutionAuthorizationEvidence
} from "../../../src/modules/courses/policies/course-authorization.js";

const instructorId = "65a1b2c3d4e5f67890123456";
const otherInstructorId = "65b1b2c3d4e5f67890123456";
const institutionId = "65f1b2c3d4e5f67890123456";

function actor(
  role: AccountRole = "instructor",
  status: AccountStatus = "active",
  id = instructorId,
  emailVerifiedAt: unknown =
    status === "active" ? new Date("2025-01-01T00:00:00.000Z") : null
): CourseActor {
  const account: AuthenticatedUserContext = {
    id,
    email: "actor@example.org",
    fullName: "Course Actor",
    role,
    status,
    emailVerifiedAt
  };
  return {
    id: account.id,
    role: account.role,
    status: account.status,
    emailVerifiedAt: account.emailVerifiedAt
  };
}

function institutionContext(
  overrides: Partial<InstitutionAuthorizationContext> = {}
): InstitutionAuthorizationContext {
  return {
    institutionStatus: "approved",
    membershipStatus: "active",
    permissions: [
      "course.create",
      "course.edit"
    ],
    ...overrides
  };
}

function evidence(
  overrides: Partial<InstitutionAuthorizationEvidence> = {}
): InstitutionAuthorizationEvidence {
  return {
    accountId: instructorId,
    institutionId,
    context: institutionContext(),
    ...overrides
  };
}

function expectPolicyError(
  operation: () => void,
  statusCode: number,
  code: string
): void {
  let caught: unknown;
  try {
    operation();
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(HttpError);
  expect(caught).toMatchObject({ statusCode, code });
}

describe("course authorization policies", () => {
  it("allows an active instructor to create an unassociated course", () => {
    expect(() =>
      authorizeInstructorCourseCreation(actor())
    ).not.toThrow();
  });

  it("requires exact approved institution context and course.create permission when creating an associated course", () => {
    expect(() =>
      authorizeInstructorCourseCreation(
        actor(),
        institutionId,
        evidence()
      )
    ).not.toThrow();

    expectPolicyError(
      () =>
        authorizeInstructorCourseCreation(
          actor(),
          institutionId,
          evidence({ institutionId: "65f2b2c3d4e5f67890123456" })
        ),
      403,
      "FORBIDDEN"
    );
  });

  it("rejects unauthenticated, blocked, and wrong-role actors", () => {
    expectPolicyError(
      () => authorizeInstructorCourseCreation(undefined),
      401,
      "UNAUTHORIZED"
    );
    expect(() =>
      authorizeInstructorCourseCreation(
        actor("instructor", "pending_verification")
      )
    ).not.toThrow();
    expectPolicyError(
      () =>
        authorizeInstructorCourseCreation(
          actor("instructor", "suspended")
        ),
      401,
      "UNAUTHORIZED"
    );
    expectPolicyError(
      () =>
        authorizeInstructorCourseCreation(
          actor("institution_admin", "active")
        ),
      403,
      "FORBIDDEN"
    );
  });

  it("allows an active instructor without an email verification timestamp", () => {
    expect(() =>
      authorizeInstructorCourseCreation(
        actor("instructor", "active", instructorId, null)
      )
    ).not.toThrow();
  });

  it("requires ownership and course.edit permission to edit an associated course", () => {
    expect(() =>
      authorizeInstructorCourseEdit(
        actor(),
        {
          ownerAccountId: new Types.ObjectId(instructorId),
          institutionId: new Types.ObjectId(institutionId)
        },
        evidence()
      )
    ).not.toThrow();

    expectPolicyError(
      () =>
        authorizeInstructorCourseEdit(
          actor(),
          { ownerAccountId: new Types.ObjectId(otherInstructorId) }
        ),
      404,
      "NOT_FOUND"
    );

    expectPolicyError(
      () =>
        authorizeInstructorCourseEdit(
          actor(),
          {
            ownerAccountId: new Types.ObjectId(instructorId),
            institutionId
          },
          evidence({
            context: institutionContext({
              permissions: ["course.create"]
            })
          })
        ),
      403,
      "FORBIDDEN"
    );
  });

  it("requires approved institution and active membership for associated courses", () => {
    for (const context of [
      institutionContext({ institutionStatus: "pending_review" }),
      institutionContext({ membershipStatus: "suspended" }),
      institutionContext({ permissions: [] })
    ]) {
      expectPolicyError(
        () =>
          authorizeInstructorCourseCreation(
            actor(),
            institutionId,
            evidence({ context })
          ),
        403,
        "FORBIDDEN"
      );
    }
  });

  it("does not require institution membership for unassociated course edits", () => {
    expect(() =>
      authorizeInstructorCourseEdit(actor(), {
        ownerAccountId: instructorId
      })
    ).not.toThrow();
  });

  it("prevents platform administrators from acting on courses they own", () => {
    expectPolicyError(
      () =>
        authorizePlatformAdministratorCourseAction(
          actor("platform_admin", "active"),
          new Types.ObjectId(instructorId)
        ),
      403,
      "FORBIDDEN"
    );

    expect(() =>
      authorizePlatformAdministratorCourseAction(
        actor("platform_admin", "active"),
        new Types.ObjectId(otherInstructorId)
      )
    ).not.toThrow();
  });

  it("allows an active platform administrator without email verification", () => {
    expect(() =>
      authorizePlatformAdministratorCourseAction(
        actor("platform_admin", "active", instructorId, null),
        new Types.ObjectId(otherInstructorId)
      )
    ).not.toThrow();
  });
});
