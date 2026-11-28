import {
  INSTITUTION_SCOPED_PERMISSIONS,
  type InstitutionRegistrationRequest
} from "@skillbridge/shared";
import mongoose, { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import {
  AccountModel,
  type AccountDocument
} from "../../../src/modules/identity/models/account.model.js";
import {
  persistNewInstitutionAccount,
  registerInstitutionForLearner
} from "../../../src/modules/identity/repositories/institution-registration.repository.js";

const registration: InstitutionRegistrationRequest = {
  fullName: "Ada Institution Admin",
  email: "ada@example.org",
  password: "A sufficiently long passphrase",
  legalName: "North Learning Centre",
  website: "https://example.org",
  location: "Nairobi",
  registrationIdentifier: "REG-12345",
  institutionType: "Community centre"
};

function mockTransactionSession() {
  const session = {
    withTransaction: vi.fn(async (callback: () => Promise<void>) => {
      await callback();
    }),
    endSession: vi.fn(async () => {})
  };
  vi.spyOn(mongoose, "startSession").mockResolvedValue(session as never);
  return session;
}

describe("institution registration persistence", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("atomically creates an active institution admin, approved institution, and full membership", async () => {
    const session = mockTransactionSession();
    const accounts: AccountDocument[] = [];
    const institutions: InstanceType<typeof InstitutionModel>[] = [];
    const memberships: InstanceType<typeof InstitutionMembershipModel>[] = [];

    vi.spyOn(AccountModel.prototype, "save").mockImplementation(
      async function (this: AccountDocument) {
        accounts.push(this);
        return this;
      }
    );
    vi.spyOn(InstitutionModel.prototype, "save").mockImplementation(
      async function (this: InstanceType<typeof InstitutionModel>) {
        institutions.push(this);
        return this;
      }
    );
    vi.spyOn(InstitutionMembershipModel.prototype, "save").mockImplementation(
      async function (
        this: InstanceType<typeof InstitutionMembershipModel>
      ) {
        memberships.push(this);
        return this;
      }
    );

    await expect(
      persistNewInstitutionAccount({
        ...registration,
        passwordHash: "$argon2id$synthetic"
      })
    ).resolves.toBe(true);

    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(session.endSession).toHaveBeenCalledOnce();
    expect(AccountModel.prototype.save).toHaveBeenCalledWith({ session });
    expect(InstitutionModel.prototype.save).toHaveBeenCalledWith({ session });
    expect(InstitutionMembershipModel.prototype.save).toHaveBeenCalledWith({
      session
    });
    const account = accounts[0];
    const institution = institutions[0];
    const membership = memberships[0];
    expect(account).toMatchObject({
      email: registration.email,
      displayName: registration.fullName,
      role: "institution_admin",
      status: "active",
      emailVerifiedAt: null
    });
    expect(institution).toMatchObject({
      displayName: registration.legalName,
      status: "approved",
      registrationIdentifier: registration.registrationIdentifier
    });
    expect(membership).toMatchObject({
      status: "active",
      permissions: INSTITUTION_SCOPED_PERMISSIONS,
      accountId: account?._id,
      institutionId: institution?._id
    });
  });

  it("promotes an existing learner atomically and invalidates their old access token", async () => {
    const session = mockTransactionSession();
    const accountId = new Types.ObjectId();
    const account = new AccountModel({
      _id: accountId,
      email: registration.email,
      displayName: registration.fullName,
      passwordHash: "$argon2id$v=19$m=65536,t=3,p=1$c2FsdA$ZGF0YQ",
      role: "institution_admin",
      status: "active",
      authVersion: 1
    });
    const findOneAndUpdate = vi
      .spyOn(AccountModel, "findOneAndUpdate")
      .mockReturnValue({
        exec: vi.fn().mockResolvedValue(account)
      } as never);
    vi.spyOn(InstitutionModel.prototype, "save").mockImplementation(
      async function (this: InstanceType<typeof InstitutionModel>) {
        return this;
      }
    );
    vi.spyOn(InstitutionMembershipModel.prototype, "save").mockImplementation(
      async function (this: InstanceType<typeof InstitutionMembershipModel>) {
        return this;
      }
    );

    const workspace = await registerInstitutionForLearner(
      accountId.toString(),
      registration
    );

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: accountId,
        role: "learner",
        status: { $in: ["active", "pending_verification"] },
        authVersion: { $lt: Number.MAX_SAFE_INTEGER }
      }),
      {
        $set: { role: "institution_admin", status: "active" },
        $inc: { authVersion: 1 }
      },
      { new: true, session }
    );
    expect(workspace).toMatchObject({
      displayName: registration.legalName,
      status: "approved",
      registrationIdentifier: registration.registrationIdentifier,
      permissions: INSTITUTION_SCOPED_PERMISSIONS
    });
  });
});
