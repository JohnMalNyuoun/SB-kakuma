import { describe, expect, it, vi } from "vitest";
import {
  DemoSeedConfigurationError,
  parseDemoSeedArguments,
  readDemoSeedPasswords
} from "../../../src/config/demo-seed.js";
import {
  DEMO_INSTITUTION_NAME,
  seedDemoEnvironment,
  type DemoSeedAccountRecord,
  type DemoSeedInstitutionRecord,
  type DemoSeedMembershipRecord,
  type DemoSeedStore
} from "../../../src/modules/identity/services/demo-seed.service.js";

const passwords = {
  learner: "Learner demo password 1",
  instructor: "Instructor demo password 2",
  institutionAdmin: "Institution demo password 3",
  platformAdmin: "Platform demo password 4"
};

function createStore() {
  const accounts = new Map<string, DemoSeedAccountRecord>();
  const institutions = new Map<string, DemoSeedInstitutionRecord>();
  const memberships = new Map<string, DemoSeedMembershipRecord>();
  const createdPasswords = new Map<string, string>();
  const store: DemoSeedStore = {
    async findAccount(email) {
      return accounts.get(email) ?? null;
    },
    async createAccount(input) {
      const account = {
        id: `account-${accounts.size + 1}`,
        role: input.role,
        status: input.status,
        emailVerifiedAt: input.emailVerifiedAt
      };
      accounts.set(input.email, account);
      createdPasswords.set(input.email, input.passwordHash);
      return account;
    },
    async findInstitutionsByName(name) {
      const institution = institutions.get(name);
      return institution ? [institution] : [];
    },
    async createInstitution(name) {
      const institution = { id: "institution-1", status: "approved" as const };
      institutions.set(name, institution);
      return institution;
    },
    async findMembership(accountId, institutionId) {
      return memberships.get(`${accountId}:${institutionId}`) ?? null;
    },
    async createMembership(input) {
      memberships.set(`${input.accountId}:${input.institutionId}`, {
        status: input.status,
        permissions: input.permissions
      });
    }
  };
  return { store, accounts, institutions, memberships, createdPasswords };
}

describe("demo seed", () => {
  it("creates verified role accounts and institution-scoped memberships", async () => {
    const state = createStore();
    const now = new Date("2026-11-26T06:00:00.000Z");
    const hashPassword = vi.fn(async (password: string) => `hashed:${password}`);

    const result = await seedDemoEnvironment(
      passwords,
      state.store,
      hashPassword,
      now
    );

    expect(result).toEqual({
      accountsCreated: 4,
      institutionCreated: true,
      membershipsCreated: 2
    });
    expect([...state.accounts.values()].map(({ role, status, emailVerifiedAt }) => ({
      role,
      status,
      emailVerifiedAt
    }))).toEqual([
      { role: "learner", status: "active", emailVerifiedAt: now },
      { role: "instructor", status: "active", emailVerifiedAt: now },
      { role: "institution_admin", status: "active", emailVerifiedAt: now },
      { role: "platform_admin", status: "active", emailVerifiedAt: now }
    ]);
    expect(state.createdPasswords.get("admin@demo.skillbridge.test")).toBe(
      `hashed:${passwords.platformAdmin}`
    );
    expect(state.institutions.has(DEMO_INSTITUTION_NAME)).toBe(true);
    expect([...state.memberships.values()].map(({ permissions }) => permissions))
      .toContainEqual(["course.teach"]);
    expect(hashPassword).toHaveBeenCalledTimes(4);
  });

  it("is repeatable without changing existing credentials or memberships", async () => {
    const state = createStore();
    const hashPassword = vi.fn(async (password: string) => `hashed:${password}`);

    await seedDemoEnvironment(passwords, state.store, hashPassword);
    const passwordSnapshot = new Map(state.createdPasswords);
    const result = await seedDemoEnvironment(passwords, state.store, hashPassword);

    expect(result).toEqual({
      accountsCreated: 0,
      institutionCreated: false,
      membershipsCreated: 0
    });
    expect(hashPassword).toHaveBeenCalledTimes(4);
    expect(state.createdPasswords).toEqual(passwordSnapshot);
  });

  it("fails safely on a conflicting pre-existing account instead of changing it", async () => {
    const state = createStore();
    state.accounts.set("learner@demo.skillbridge.test", {
      id: "existing-account",
      role: "platform_admin",
      status: "active",
      emailVerifiedAt: new Date()
    });
    const hashPassword = vi.fn(async (password: string) => `hashed:${password}`);

    await expect(
      seedDemoEnvironment(passwords, state.store, hashPassword)
    ).rejects.toThrow(/does not match the required verified role/);
    expect(hashPassword).not.toHaveBeenCalled();
    expect(state.accounts.get("learner@demo.skillbridge.test")?.role)
      .toBe("platform_admin");
  });

  it("requires explicit confirmation and four distinct protected passwords", () => {
    expect(() => parseDemoSeedArguments([])).toThrow(DemoSeedConfigurationError);
    expect(() => parseDemoSeedArguments(["--confirm"])).not.toThrow();
    expect(() =>
      readDemoSeedPasswords({
        DEMO_SEED_LEARNER_PASSWORD: "short"
      })
    ).toThrow(/12-128 characters/);
    expect(() =>
      readDemoSeedPasswords({
        DEMO_SEED_LEARNER_PASSWORD: "same password value",
        DEMO_SEED_INSTRUCTOR_PASSWORD: "same password value",
        DEMO_SEED_INSTITUTION_ADMIN_PASSWORD: "same password value",
        DEMO_SEED_PLATFORM_ADMIN_PASSWORD: "same password value"
      })
    ).toThrow(/distinct password/);
  });
});
