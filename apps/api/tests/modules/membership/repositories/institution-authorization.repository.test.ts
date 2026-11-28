import type {
  InstitutionMembershipStatus,
  InstitutionScopedPermission,
  InstitutionStatus
} from "@skillbridge/shared";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const modelMocks = vi.hoisted(() => ({
  findMembership: vi.fn<
    (filter: { accountId: string; institutionId: string }) => unknown
  >(),
  findInstitution: vi.fn<(institutionId: string) => unknown>()
}));

vi.mock(
  "../../../../src/modules/membership/models/institution-membership.model.js",
  () => ({
    InstitutionMembershipModel: { findOne: modelMocks.findMembership }
  })
);

vi.mock(
  "../../../../src/modules/institutions/models/institution.model.js",
  () => ({
    InstitutionModel: { findById: modelMocks.findInstitution }
  })
);

import {
  findInstitutionAuthorizationContext
} from "../../../../src/modules/membership/repositories/institution-authorization.repository.js";
import {
  requireInstitutionPermission
} from "../../../../src/modules/authorization/policies/institution-permission.js";
import { createPolicyTestApp } from "../../authorization/policy-test-app.js";

const accountId = "65a1b2c3d4e5f67890123456";
const otherAccountId = "65b1b2c3d4e5f67890123456";
const institutionId = "65f1b2c3d4e5f67890123456";
const otherInstitutionId = "65f2b2c3d4e5f67890123456";
const permission: InstitutionScopedPermission =
  "institution.manage_settings";

interface MembershipRecord {
  accountId: string;
  institutionId: string;
  status: InstitutionMembershipStatus;
  permissions: InstitutionScopedPermission[];
}

interface InstitutionRecord {
  id: string;
  status: InstitutionStatus;
}

const memberships: MembershipRecord[] = [];
const institutions: InstitutionRecord[] = [];

function createQuery(value: unknown, error?: Error) {
  return {
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: error
      ? vi.fn().mockRejectedValue(error)
      : vi.fn().mockResolvedValue(value)
  };
}

function authenticatedUser() {
  return {
    id: accountId,
    email: "repository-test@example.org",
    fullName: "Repository Test",
    role: "instructor",
    status: "active",
    emailVerifiedAt: new Date()
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  memberships.length = 0;
  institutions.length = 0;

  modelMocks.findMembership.mockImplementation((filter) => {
    const membership = memberships.find(
      (record) =>
        record.accountId === filter.accountId &&
        record.institutionId === filter.institutionId
    );

    return createQuery(
      membership
        ? {
            status: membership.status,
            permissions: membership.permissions
          }
        : null
    );
  });
  modelMocks.findInstitution.mockImplementation((requestedInstitutionId) => {
    const institution = institutions.find(
      (record) => record.id === requestedInstitutionId
    );

    return createQuery(
      institution ? { status: institution.status } : null
    );
  });
});

describe("institution authorization repository", () => {
  it("queries membership by both account ID and exact requested institution ID", async () => {
    memberships.push({
      accountId,
      institutionId,
      status: "active",
      permissions: [permission]
    });
    institutions.push({ id: institutionId, status: "approved" });

    await expect(
      findInstitutionAuthorizationContext(accountId, institutionId)
    ).resolves.toEqual({
      institutionStatus: "approved",
      membershipStatus: "active",
      permissions: [permission]
    });

    expect(modelMocks.findMembership).toHaveBeenCalledWith({
      accountId,
      institutionId
    });
    expect(modelMocks.findInstitution).toHaveBeenCalledWith(institutionId);
  });

  it("does not accept memberships belonging to another institution or account", async () => {
    memberships.push(
      {
        accountId,
        institutionId: otherInstitutionId,
        status: "active",
        permissions: [permission]
      },
      {
        accountId: otherAccountId,
        institutionId,
        status: "active",
        permissions: [permission]
      }
    );
    institutions.push({ id: institutionId, status: "approved" });

    await expect(
      findInstitutionAuthorizationContext(accountId, institutionId)
    ).resolves.toBeNull();

    expect(modelMocks.findMembership).toHaveBeenCalledWith({
      accountId,
      institutionId
    });
  });

  it("returns no authorization context when the membership is missing", async () => {
    institutions.push({ id: institutionId, status: "approved" });

    await expect(
      findInstitutionAuthorizationContext(accountId, institutionId)
    ).resolves.toBeNull();
  });

  it("propagates repository failures and lets the policy return a generic 503", async () => {
    const repositoryError = new Error("private database diagnostics");
    modelMocks.findMembership.mockReturnValue(
      createQuery(null, repositoryError)
    );

    await expect(
      findInstitutionAuthorizationContext(accountId, institutionId)
    ).rejects.toBe(repositoryError);

    const response = await request(
      createPolicyTestApp(
        authenticatedUser(),
        [
          requireInstitutionPermission(permission, {
            findAuthorizationContext: findInstitutionAuthorizationContext
          })
        ],
        "/institutions/:institutionId/settings"
      )
    )
      .get(`/institutions/${institutionId}/settings`)
      .expect(503);

    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(JSON.stringify(response.body)).not.toContain(
      "private database diagnostics"
    );
  });
});
