import {
  INSTITUTION_SCOPED_PERMISSIONS,
  type AccountRole,
  type AccountStatus,
  type InstitutionMembershipStatus,
  type InstitutionScopedPermission,
  type InstitutionStatus
} from "@skillbridge/shared";

export const DEMO_INSTITUTION_NAME = "SkillBridge Demo Institute";

const demoAccountDefinitions: Array<{
  email: string;
  displayName: string;
  role: AccountRole;
  passwordKey: keyof DemoSeedPasswords;
}> = [
  {
    email: "learner@demo.skillbridge.test",
    displayName: "Demo Learner",
    role: "learner",
    passwordKey: "learner"
  },
  {
    email: "instructor@demo.skillbridge.test",
    displayName: "Demo Instructor",
    role: "instructor",
    passwordKey: "instructor"
  },
  {
    email: "institution@demo.skillbridge.test",
    displayName: "Demo Institution Administrator",
    role: "institution_admin",
    passwordKey: "institutionAdmin"
  },
  {
    email: "admin@demo.skillbridge.test",
    displayName: "Demo Platform Administrator",
    role: "platform_admin",
    passwordKey: "platformAdmin"
  }
];

export interface DemoSeedPasswords {
  learner: string;
  instructor: string;
  institutionAdmin: string;
  platformAdmin: string;
}

export interface DemoSeedAccountRecord {
  id: string;
  role: AccountRole;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
}

export interface DemoSeedInstitutionRecord {
  id: string;
  status: InstitutionStatus;
}

export interface DemoSeedMembershipRecord {
  status: InstitutionMembershipStatus;
  permissions: InstitutionScopedPermission[];
}

export interface DemoSeedStore {
  findAccount(email: string): Promise<DemoSeedAccountRecord | null>;
  createAccount(input: {
    email: string;
    displayName: string;
    passwordHash: string;
    role: AccountRole;
    status: "active";
    authVersion: 0;
    emailVerifiedAt: Date;
    passwordChangedAt: null;
  }): Promise<DemoSeedAccountRecord>;
  findInstitutionsByName(
    displayName: string
  ): Promise<DemoSeedInstitutionRecord[]>;
  createInstitution(displayName: string): Promise<DemoSeedInstitutionRecord>;
  findMembership(
    accountId: string,
    institutionId: string
  ): Promise<DemoSeedMembershipRecord | null>;
  createMembership(input: {
    accountId: string;
    institutionId: string;
    status: "active";
    permissions: InstitutionScopedPermission[];
  }): Promise<void>;
}

export interface DemoSeedResult {
  accountsCreated: number;
  institutionCreated: boolean;
  membershipsCreated: number;
}

function isVerifiedAtOrBefore(value: Date | null, now: Date): boolean {
  return value instanceof Date && Number.isFinite(value.getTime()) &&
    value.getTime() <= now.getTime();
}

function samePermissions(
  actual: InstitutionScopedPermission[],
  expected: InstitutionScopedPermission[]
): boolean {
  return (
    actual.length === expected.length &&
    expected.every((permission) => actual.includes(permission))
  );
}

async function ensureAccount(
  definition: (typeof demoAccountDefinitions)[number],
  passwords: DemoSeedPasswords,
  store: DemoSeedStore,
  hashPassword: (password: string) => Promise<string>,
  now: Date
): Promise<{ account: DemoSeedAccountRecord; created: boolean }> {
  const existing = await store.findAccount(definition.email);
  if (existing) {
    if (
      existing.role !== definition.role ||
      existing.status !== "active" ||
      !isVerifiedAtOrBefore(existing.emailVerifiedAt, now)
    ) {
      throw new Error(
        `Existing demo account ${definition.email} does not match the required verified role.`
      );
    }
    return { account: existing, created: false };
  }

  const passwordHash = await hashPassword(passwords[definition.passwordKey]);
  const account = await store.createAccount({
    email: definition.email,
    displayName: definition.displayName,
    passwordHash,
    role: definition.role,
    status: "active",
    authVersion: 0,
    emailVerifiedAt: now,
    passwordChangedAt: null
  });
  return { account, created: true };
}

export async function seedDemoEnvironment(
  passwords: DemoSeedPasswords,
  store: DemoSeedStore,
  hashPassword: (password: string) => Promise<string>,
  now: Date = new Date()
): Promise<DemoSeedResult> {
  let accountsCreated = 0;
  const accounts = new Map<AccountRole, DemoSeedAccountRecord>();

  for (const definition of demoAccountDefinitions) {
    const result = await ensureAccount(
      definition,
      passwords,
      store,
      hashPassword,
      now
    );
    if (result.created) {
      accountsCreated += 1;
    }
    accounts.set(definition.role, result.account);
  }

  const institutions = await store.findInstitutionsByName(
    DEMO_INSTITUTION_NAME
  );
  if (institutions.length > 1) {
    throw new Error("Multiple demo institutions already exist.");
  }
  const institution = institutions[0] ??
    (await store.createInstitution(DEMO_INSTITUTION_NAME));
  if (institution.status !== "approved") {
    throw new Error("The existing demo institution is not approved.");
  }

  const institutionAdmin = accounts.get("institution_admin");
  const instructor = accounts.get("instructor");
  if (!institutionAdmin || !instructor) {
    throw new Error("Demo institution members could not be resolved.");
  }

  const expectedMemberships: Array<{
    accountId: string;
    permissions: InstitutionScopedPermission[];
  }> = [
    {
      accountId: institutionAdmin.id,
      permissions: [...INSTITUTION_SCOPED_PERMISSIONS]
    },
    {
      accountId: instructor.id,
      permissions: ["course.teach"]
    }
  ];
  let membershipsCreated = 0;

  for (const membership of expectedMemberships) {
    const existing = await store.findMembership(
      membership.accountId,
      institution.id
    );
    if (existing) {
      if (
        existing.status !== "active" ||
        !samePermissions(existing.permissions, membership.permissions)
      ) {
        throw new Error(
          "An existing demo institution membership does not match the required scoped permissions."
        );
      }
      continue;
    }
    await store.createMembership({
      accountId: membership.accountId,
      institutionId: institution.id,
      status: "active",
      permissions: membership.permissions
    });
    membershipsCreated += 1;
  }

  return {
    accountsCreated,
    institutionCreated: institutions.length === 0,
    membershipsCreated
  };
}
