import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import {
  INSTITUTION_SCOPED_PERMISSIONS
} from "@skillbridge/shared";
import { AccountModel } from "../../../src/modules/identity/models/account.model.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";
import { PlatformAdminProvisioningEventModel } from "../../../src/modules/identity/models/platform-admin-provisioning-event.model.js";
import {
  DEMO_ACCOUNT_INSTITUTION_NAME,
  provisionDemoAccount
} from "../../../src/modules/identity/services/demo-account-provisioning.service.js";
import { hashPassword, verifyPassword } from "../../../src/modules/identity/services/password-hasher.js";

const TEST_DATABASE_PREFIX = "sb_local_account_test_";
const createdAccountIds: Types.ObjectId[] = [];
const createdInstitutionIds: Types.ObjectId[] = [];

let replicaSet: MongoMemoryReplSet | undefined;

async function createAccount(
  role: "learner" | "instructor" | "institution_admin" | "platform_admin",
  email: string,
  platformAdminReason?: string
): Promise<string> {
  const result = await provisionDemoAccount({
    email,
    displayName: `${role} Test Account`,
    passwordHash: await hashPassword("local-test-password-2026"),
    role,
    operator: "integration-test",
    ...(platformAdminReason ? { platformAdminReason } : {})
  });
  createdAccountIds.push(new Types.ObjectId(result.id));
  return result.id;
}

describe("demo account provisioning", () => {
  beforeAll(async () => {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Demo account tests refuse production mode.");
    }

    const databaseName =
      `${TEST_DATABASE_PREFIX}${randomUUID().replace(/-/g, "")}`;
    if (
      !databaseName.startsWith(TEST_DATABASE_PREFIX) ||
      databaseName === "skillbridge2" ||
      databaseName === "skillbridge2_demo"
    ) {
      throw new Error("Refusing to use a non-test account database.");
    }

    replicaSet = await MongoMemoryReplSet.create({
      replSet: { count: 1 }
    });
    await replicaSet.waitUntilRunning();
    await mongoose.connect(replicaSet.getUri(databaseName), { dbName: databaseName });

    const database = mongoose.connection.db;
    if (!database) {
      throw new Error("MongoDB test connection has no selected database.");
    }
    const hello = await database.admin().command({ hello: 1 });
    if (typeof hello.setName !== "string") {
      throw new Error("Demo account tests require a MongoDB replica set.");
    }

    await Promise.all([
      AccountModel.createIndexes(),
      InstitutionModel.createIndexes(),
      InstitutionMembershipModel.createIndexes(),
      PlatformAdminProvisioningEventModel.createIndexes()
    ]);
  }, 300_000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (createdAccountIds.length > 0) {
        await Promise.all([
          InstitutionMembershipModel.deleteMany({
            accountId: { $in: createdAccountIds }
          }).exec(),
          PlatformAdminProvisioningEventModel.deleteMany({
            targetAccountId: { $in: createdAccountIds }
          }).exec(),
          AccountModel.deleteMany({
            _id: { $in: createdAccountIds }
          }).exec()
        ]);
      }
      if (createdInstitutionIds.length > 0) {
        await InstitutionMembershipModel.deleteMany({
          institutionId: { $in: createdInstitutionIds }
        }).exec();
        await InstitutionModel.deleteMany({
          _id: { $in: createdInstitutionIds }
        }).exec();
      }
    }

    await mongoose.disconnect();
    await replicaSet?.stop();
  }, 30_000);

  it("creates an active, verified learner with a hashed password", async () => {
    const id = await createAccount(
      "learner",
      `learner-${randomUUID()}@local.test`
    );
    const account = await AccountModel.findById(id)
      .select("+passwordHash")
      .exec();

    expect(account?.role).toBe("learner");
    expect(account?.status).toBe("active");
    expect(account?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(account?.authVersion).toBe(0);
    expect(account?.passwordHash).not.toBe("local-test-password-2026");
    await expect(
      verifyPassword(
        account?.passwordHash ?? "",
        "local-test-password-2026"
      )
    ).resolves.toBe(true);
  });

  it("creates an active, verified instructor without granting institution access", async () => {
    const id = await createAccount(
      "instructor",
      `instructor-${randomUUID()}@local.test`
    );
    const [account, membershipCount] = await Promise.all([
      AccountModel.findById(id).exec(),
      InstitutionMembershipModel.countDocuments({ accountId: id }).exec()
    ]);

    expect(account?.role).toBe("instructor");
    expect(account?.status).toBe("active");
    expect(account?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(account?.authVersion).toBe(0);
    expect(membershipCount).toBe(0);
  });

  it("creates institution admins with only institution-scoped membership", async () => {
    const id = await createAccount(
      "institution_admin",
      `institution-${randomUUID()}@local.test`
    );
    const membership = await InstitutionMembershipModel.findOne({
      accountId: id
    }).exec();
    const institution = await InstitutionModel.findById(
      membership?.institutionId
    ).exec();

    if (institution) {
      createdInstitutionIds.push(institution._id);
    }
    expect(institution?.displayName).toBe(DEMO_ACCOUNT_INSTITUTION_NAME);
    expect(institution?.status).toBe("approved");
    expect(membership?.status).toBe("active");
    expect(membership?.permissions).toEqual([
      ...INSTITUTION_SCOPED_PERMISSIONS
    ]);
  });

  it("records platform administrator creation in the same transaction", async () => {
    const id = await createAccount(
      "platform_admin",
      `admin-${randomUUID()}@local.test`,
      "Local demo administrator for testing."
    );
    const [account, events] = await Promise.all([
      AccountModel.findById(id).exec(),
      PlatformAdminProvisioningEventModel.find({
        targetAccountId: id
      }).exec()
    ]);

    expect(account?.role).toBe("platform_admin");
    expect(account?.status).toBe("active");
    expect(account?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(account?.authVersion).toBe(0);
    expect(events).toHaveLength(1);
    expect(events[0]?.operator).toBe("integration-test");
    expect(events[0]?.reason).toBe(
      "Local demo administrator for testing."
    );
  });
});
