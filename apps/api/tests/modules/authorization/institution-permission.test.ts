import type {
  AccountRole,
  AccountStatus,
  InstitutionMembershipStatus,
  InstitutionScopedPermission
} from "@skillbridge/shared";
import type { AuthenticatedUserContext } from "../../../src/middleware/authentication.js";
import { Writable } from "node:stream";
import { createLogger } from "../../../src/logging/logger.js";
import {
  requireInstitutionPermission,
  type FindInstitutionAuthorizationContext
} from "../../../src/modules/authorization/policies/institution-permission.js";
import type { InstitutionAuthorizationContext } from "../../../src/modules/membership/repositories/institution-authorization.repository.js";
import { createPolicyTestApp } from "./policy-test-app.js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const accountId = "65a1b2c3d4e5f67890123456";
const institutionId = "65f1b2c3d4e5f67890123456";
const otherInstitutionId = "65f2b2c3d4e5f67890123456";
const permission: InstitutionScopedPermission =
  "institution.manage_settings";

function account(
  role: AccountRole = "instructor",
  status: AccountStatus = "active"
): AuthenticatedUserContext {
  return {
    id: accountId,
    email: "membership-user@example.org",
    fullName: "Membership User",
    role,
    status,
    emailVerifiedAt:
      status === "active" ? new Date("2025-01-01T00:00:00.000Z") : null
  };
}

function authorizationContext(
  overrides: Partial<InstitutionAuthorizationContext> = {}
): InstitutionAuthorizationContext {
  return {
    institutionStatus: "approved",
    membershipStatus: "active",
    permissions: [permission],
    ...overrides
  };
}

function createInstitutionApp(
  user: unknown,
  findAuthorizationContext: FindInstitutionAuthorizationContext,
  policies = [
    requireInstitutionPermission(permission, { findAuthorizationContext })
  ],
  logger?: ReturnType<typeof createLogger>
) {
  return createPolicyTestApp(
    user,
    policies,
    "/institutions/:institutionId/settings",
    logger
  );
}

describe("institution-scoped permission policy", () => {
  it("allows an active membership with the requested permission at the target institution", async () => {
    const findAuthorizationContext = vi.fn(async () =>
      authorizationContext()
    );

    await request(createInstitutionApp(account(), findAuthorizationContext))
      .get(`/institutions/${institutionId}/settings`)
      .expect(204);

    expect(findAuthorizationContext).toHaveBeenCalledWith(
      accountId,
      institutionId
    );
  });

  it("rejects a missing membership", async () => {
    await request(
      createInstitutionApp(account(), async () => null)
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(403);
  });

  it("rejects membership for a different institution", async () => {
    const findAuthorizationContext: FindInstitutionAuthorizationContext =
      async (_account, requestedInstitutionId) =>
        requestedInstitutionId === institutionId
          ? authorizationContext()
          : null;

    const response = await request(
      createInstitutionApp(account(), findAuthorizationContext)
    )
      .get(`/institutions/${otherInstitutionId}/settings`)
      .expect(403);

    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it.each([
    "invited",
    "suspended",
    "revoked"
  ] as const)(
    "rejects a %s membership",
    async (membershipStatus: InstitutionMembershipStatus) => {
      await request(
        createInstitutionApp(account(), async () =>
          authorizationContext({ membershipStatus })
        )
      )
        .get(`/institutions/${institutionId}/settings`)
        .expect(403);
    }
  );

  it("rejects a membership without the requested permission", async () => {
    await request(
      createInstitutionApp(account(), async () =>
        authorizationContext({ permissions: ["course.teach"] })
      )
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(403);
  });

  it("requires the institution itself to be approved", async () => {
    await request(
      createInstitutionApp(account(), async () =>
        authorizationContext({ institutionStatus: "suspended" })
      )
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(403);
  });

  it.each(["instructor", "institution_admin"] as const)(
    "does not grant institution permission from the global role %s alone",
    async (role) => {
      const findAuthorizationContext = vi.fn(async () => null);

      await request(
        createInstitutionApp(account(role), findAuthorizationContext)
      )
        .get(`/institutions/${institutionId}/settings`)
        .expect(403);

      expect(findAuthorizationContext).toHaveBeenCalledWith(
        accountId,
        institutionId
      );
    }
  );

  it("allows pending users with an approved institution membership and permission", async () => {
    const findAuthorizationContext = vi.fn(async () =>
      authorizationContext()
    );
    const response = await request(
      createInstitutionApp(
        account("institution_admin", "pending_verification"),
        findAuthorizationContext,
        [requireInstitutionPermission(permission, { findAuthorizationContext })]
      )
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(204);

    expect(response.status).toBe(204);
    expect(findAuthorizationContext).toHaveBeenCalledWith(
      accountId,
      institutionId
    );
  });

  it("allows active accounts without an email verification timestamp when membership grants permission", async () => {
    const findAuthorizationContext = vi.fn(async () =>
      authorizationContext()
    );
    const response = await request(
      createInstitutionApp(
        { ...account(), emailVerifiedAt: null },
        findAuthorizationContext
      )
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(204);

    expect(response.status).toBe(204);
    expect(findAuthorizationContext).toHaveBeenCalledOnce();
  });

  it("maps repository failures to a safe SERVICE_UNAVAILABLE response and log", async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      }
    });
    const logger = createLogger("development", destination);
    const response = await request(
      createInstitutionApp(
        account(),
        async () => {
          throw new Error("private membership record and database details");
        },
        undefined,
        logger
      )
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(503);

    await new Promise<void>((resolve) => setImmediate(resolve));
    const output = JSON.stringify(response.body) + chunks.join("");

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(output).not.toContain("private membership record");
    expect(output).not.toContain(accountId);
    expect(output).not.toContain(institutionId);
  });

  it("requires authenticated context before querying membership", async () => {
    const findAuthorizationContext = vi.fn(async () =>
      authorizationContext()
    );
    const response = await request(
      createInstitutionApp(undefined, findAuthorizationContext)
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(401);

    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(findAuthorizationContext).not.toHaveBeenCalled();
  });
});
