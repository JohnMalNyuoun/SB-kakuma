import {
  ACCOUNT_ROLES,
  ACCOUNT_STATUSES,
  type AccountRole,
  type AccountStatus
} from "@skillbridge/shared";
import { describe, expect, it } from "vitest";
import {
  AccountModel,
  accountSchema
} from "../../../src/modules/identity/models/account.model.js";
import {
  createPublicInstitutionAccount,
  createPublicLearnerAccount
} from "../../../src/modules/identity/services/account.factory.js";

const validPasswordHash = "$argon2id$v=19$m=65536,t=3,p=1$c2FsdA$ZGF0YQ";

describe("Account model", () => {
  it("defines exactly the approved global roles and account statuses", () => {
    expect(ACCOUNT_ROLES).toEqual([
      "learner",
      "instructor",
      "institution_admin",
      "platform_admin"
    ]);
    expect(ACCOUNT_STATUSES).toEqual([
      "pending_verification",
      "active",
      "suspended",
      "disabled",
      "closed"
    ]);
    expect(accountSchema.path("role")).toBeDefined();
  });

  it("normalizes the email and creates public learner accounts as active", async () => {
    const account = createPublicLearnerAccount({
      email: "  Learner@Example.ORG ",
      displayName: " Learner ",
      passwordHash: validPasswordHash
    });

    await account.validate();

    expect(account.email).toBe("Learner@Example.ORG");
    expect(account.normalizedEmail).toBe("learner@example.org");
    expect(account.displayName).toBe("Learner");
    expect(account.role).toBe("learner");
    expect(account.status).toBe("active");
    expect(account.emailVerifiedAt).toBeNull();
    expect(account.authVersion).toBe(0);
    expect(accountSchema.options.timestamps).toBe(true);
  });

  it("does not claim email verification for a newly registered learner", async () => {
    const account = createPublicLearnerAccount({
      email: "  Learner@Example.ORG ",
      displayName: " Learner ",
      passwordHash: validPasswordHash
    });

    await account.validate();

    expect(account.email).toBe("Learner@Example.ORG");
    expect(account.normalizedEmail).toBe("learner@example.org");
    expect(account.role).toBe("learner");
    expect(account.status).toBe("active");
    expect(account.emailVerifiedAt).toBeNull();
    expect(account.toObject()).not.toHaveProperty("emailVerificationTokenHash");
    expect(account.toObject()).not.toHaveProperty("emailVerificationExpiresAt");
    expect(account.toObject()).not.toHaveProperty(
      "emailVerificationLastSentAt"
    );
    expect(account.authVersion).toBe(0);
  });

  it("creates institution accounts as active institution administrators", async () => {
    const account = createPublicInstitutionAccount({
      email: "admin@example.org",
      displayName: "Institution Contact",
      passwordHash: validPasswordHash
    });

    await account.validate();

    expect(account.role).toBe("institution_admin");
    expect(account.status).toBe("active");
    expect(account.emailVerifiedAt).toBeNull();
  });

  it("defaults the schema role and validates every approved role", async () => {
    const defaultAccount = new AccountModel({
      email: "default@example.org",
      displayName: "Default",
      passwordHash: validPasswordHash
    });

    await defaultAccount.validate();
    expect(defaultAccount.role).toBe("learner");

    for (const role of ACCOUNT_ROLES) {
      const account = new AccountModel({
        email: `${role}@example.org`,
        displayName: role,
        passwordHash: validPasswordHash,
        role,
        status: "active"
      });

      await expect(account.validate()).resolves.toBeUndefined();
    }
  });

  it("ignores caller-supplied role and status in the public account factory", async () => {
    const inputWithPrivilegedFields = {
      email: "learner@example.org",
      displayName: "Learner",
      passwordHash: validPasswordHash,
      role: "platform_admin",
      status: "active",
      authVersion: 999
    };
    const account = createPublicLearnerAccount(inputWithPrivilegedFields);

    await account.validate();

    expect(account.role).toBe("learner");
    expect(account.status).toBe("active");
    expect(account.authVersion).toBe(0);
  });

  it("validates every approved status and authVersion constraints", async () => {
    for (const status of ACCOUNT_STATUSES) {
      const account = new AccountModel({
        email: `${status}@example.org`,
        displayName: status,
        passwordHash: validPasswordHash,
        role: "learner",
        status,
        authVersion: 0
      });
      await expect(account.validate()).resolves.toBeUndefined();
    }

    for (const authVersion of [0, 1, 42]) {
      const account = new AccountModel({
        email: `version-${authVersion}@example.org`,
        displayName: "Version",
        passwordHash: validPasswordHash,
        role: "learner",
        status: "active",
        authVersion
      });
      await expect(account.validate()).resolves.toBeUndefined();
    }

    for (const authVersion of [-1, 1.5, "1", null, Number.NaN]) {
      const account = new AccountModel({
        email: "invalid-version@example.org",
        displayName: "Invalid Version",
        passwordHash: validPasswordHash,
        role: "learner",
        status: "active",
        authVersion
      });
      await expect(account.validate()).rejects.toThrow();
    }
  });

  it("rejects account roles and statuses outside the shared enumerations", async () => {
    const invalidRoleAccount = createPublicLearnerAccount({
      email: "learner@example.org",
      displayName: "Learner",
      passwordHash: validPasswordHash
    });
    invalidRoleAccount.role = "unrecognized" as AccountRole;

    await expect(invalidRoleAccount.validate()).rejects.toThrow();

    const invalidStatusAccount = createPublicLearnerAccount({
      email: "learner@example.org",
      displayName: "Learner",
      passwordHash: validPasswordHash
    });
    invalidStatusAccount.status = "unrecognized" as AccountStatus;

    await expect(invalidStatusAccount.validate()).rejects.toThrow();
  });

  it("requires a password hash and omits it from serialized account data", async () => {
    const account = createPublicLearnerAccount({
      email: "learner@example.org",
      displayName: "Learner",
      passwordHash: validPasswordHash
    });

    await account.validate();

    expect(accountSchema.path("passwordHash").options.select).toBe(false);
    expect(account.toJSON()).not.toHaveProperty("passwordHash");
    expect(account.toObject()).not.toHaveProperty("passwordHash");
    expect(account.toJSON()).not.toHaveProperty("authVersion");
    expect(account.toObject()).not.toHaveProperty("authVersion");
    expect(account.toJSON()).not.toHaveProperty("emailVerificationTokenHash");
    expect(account.toObject()).not.toHaveProperty("emailVerificationTokenHash");
    expect(account.toJSON()).not.toHaveProperty("emailVerificationExpiresAt");

    const plaintextPassword = createPublicLearnerAccount({
      email: "learner@example.org",
      displayName: "Learner",
      passwordHash: "plaintext"
    });
    await expect(plaintextPassword.validate()).rejects.toThrow();
  });

  it("omits encrypted MFA secrets, challenges, recovery hashes, and counters from serialization", async () => {
    const account = new AccountModel({
      email: "admin@example.org",
      displayName: "Admin",
      passwordHash: validPasswordHash,
      role: "platform_admin",
      status: "active",
      platformAdminMfaEnabled: true,
      platformAdminMfaSecretEncrypted: "v1.encrypted",
      platformAdminMfaPendingSecretEncrypted: "v1.pending",
      platformAdminMfaChallengeId: "challenge-id",
      platformAdminMfaChallengeExpiresAt: new Date(),
      platformAdminMfaFailedAttempts: 2,
      platformAdminMfaLockedUntil: new Date(),
      platformAdminMfaRecoveryCodeHashes: ["a".repeat(64)],
      platformAdminMfaLastUsedStep: 123
    });

    await account.validate();
    const serialized = account.toJSON();

    for (const field of [
      "platformAdminMfaSecretEncrypted",
      "platformAdminMfaPendingSecretEncrypted",
      "platformAdminMfaChallengeId",
      "platformAdminMfaChallengeExpiresAt",
      "platformAdminMfaFailedAttempts",
      "platformAdminMfaLockedUntil",
      "platformAdminMfaRecoveryCodeHashes",
      "platformAdminMfaLastUsedStep"
    ]) {
      expect(serialized).not.toHaveProperty(field);
    }
    expect(serialized.platformAdminMfaEnabled).toBe(true);
  });

  it("declares a unique index on the normalized email", () => {
    const emailIndex = accountSchema
      .indexes()
      .find(([keys]) => keys.normalizedEmail === 1);

    expect(emailIndex?.[1]).toMatchObject({
      unique: true,
      name: "uniq_accounts_normalized_email"
    });
  });

  it("normalizes equivalent email spellings to the same unique index key", async () => {
    const upperCaseEmail = new AccountModel({
      email: " Person@Example.ORG ",
      displayName: "Person",
      passwordHash: validPasswordHash
    });
    const lowerCaseEmail = new AccountModel({
      email: "person@example.org",
      displayName: "Person",
      passwordHash: validPasswordHash
    });

    await Promise.all([
      upperCaseEmail.validate(),
      lowerCaseEmail.validate()
    ]);

    expect(upperCaseEmail.normalizedEmail).toBe("person@example.org");
    expect(lowerCaseEmail.normalizedEmail).toBe("person@example.org");
  });
});
