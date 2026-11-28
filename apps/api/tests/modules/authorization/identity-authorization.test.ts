import {
  ACCOUNT_ROLES,
  type AccountRole,
  type AccountStatus
} from "@skillbridge/shared";
import type { AuthenticatedUserContext } from "../../../src/middleware/authentication.js";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  requireAnyRole,
  requireAuthentication,
  requireRole
} from "../../../src/modules/authorization/policies/identity-authorization.js";
import { createPolicyTestApp } from "./policy-test-app.js";

function account(
  role: AccountRole = "learner",
  status: AccountStatus = "active",
  emailVerifiedAt: unknown =
    status === "active" ? new Date("2025-01-01T00:00:00.000Z") : null
): AuthenticatedUserContext {
  return {
    id: "65a1b2c3d4e5f67890123456",
    email: "policy-user@example.org",
    fullName: "Policy User",
    role,
    status,
    emailVerifiedAt
  };
}

describe("identity authorization policies", () => {
  it.each(ACCOUNT_ROLES)(
    "recognizes the approved global role %s",
    async (role) => {
      const response = await request(
        createPolicyTestApp(account(role), [requireRole(role)])
      )
        .get("/protected")
        .expect(204);

      expect(response.status).toBe(204);
    }
  );

  it("allows any one of the configured roles", async () => {
    await request(
      createPolicyTestApp(
        account("platform_admin"),
        [requireAnyRole("instructor", "platform_admin")]
      )
    )
      .get("/protected")
      .expect(204);
  });

  it("returns FORBIDDEN when an authenticated user lacks the required role", async () => {
    const response = await request(
      createPolicyTestApp(account("learner"), [requireRole("platform_admin")])
    )
      .get("/protected")
      .expect(403);

    expect(response.body.error.code).toBe("FORBIDDEN");
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
  });

  it("returns UNAUTHORIZED when authentication context is missing", async () => {
    const response = await request(
      createPolicyTestApp(undefined, [requireAuthentication()])
    )
      .get("/protected")
      .expect(401);

    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects unknown roles and blocked account statuses", async () => {
    const unknownRole = {
      ...account(),
      role: "unrecognized_role"
    };

    await request(
      createPolicyTestApp(unknownRole, [requireRole("platform_admin")])
    )
      .get("/protected")
      .expect(401);

    for (const status of ["suspended", "disabled", "closed"] as const) {
      await request(
        createPolicyTestApp(account("platform_admin", status), [
          requireRole("platform_admin")
        ])
      )
        .get("/protected")
        .expect(401);
    }
  });

  it("allows pending users through authentication-only basic identity policies", async () => {
    await request(
      createPolicyTestApp(account("learner", "pending_verification"), [
        requireAuthentication()
      ])
    )
      .get("/protected")
      .expect(204);
  });

  it("does not authorize from a client-supplied role", async () => {
    const app = createPolicyTestApp(account("learner"), [
      requireRole("platform_admin")
    ]);

    await request(app)
      .get("/protected")
      .set("Content-Type", "application/json")
      .send({ role: "platform_admin" })
      .expect(403);
  });
});
