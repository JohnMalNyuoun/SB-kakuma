import { vi, beforeEach, describe, expect, it } from "vitest";

const repository = vi.hoisted(() => ({
  beginPlatformAdminMfaChallenge: vi.fn(),
  completePlatformAdminMfaEnrollment: vi.fn(),
  completePlatformAdminMfaLogin: vi.fn(),
  findPlatformAdminMfaAccount: vi.fn(),
  recordPlatformAdminMfaFailure: vi.fn()
}));

vi.mock(
  "../../../src/modules/identity/repositories/platform-admin-mfa.repository.js",
  () => repository
);

import type { JwtSigningConfiguration } from "../../../src/config/jwt.js";
import type { VerifiedLogin } from "../../../src/modules/identity/services/login.service.js";
import {
  decryptTotpSecret,
  createTotpCode,
  encryptTotpSecret,
  hashRecoveryCode
} from "../../../src/modules/identity/services/platform-admin-mfa.crypto.js";
import {
  createPlatformAdminMfaService
} from "../../../src/modules/identity/services/platform-admin-mfa.service.js";
import type {
  PlatformAdminMfaAccount,
  PlatformAdminMfaChallenge
} from "../../../src/modules/identity/repositories/platform-admin-mfa.repository.js";

const accountId = "65a1b2c3d4e5f67890123456";
const now = new Date("2026-11-25T10:00:00.000Z");
const encryptionKey = Buffer.from("0123456789abcdef0123456789abcdef");
const signing: JwtSigningConfiguration = {
  secret: Buffer.from("abcdef0123456789abcdef0123456789"),
  issuer: "https://api.skillbridge.test",
  audience: "skillbridge-api-test",
  keyId: "test-key",
  expiresInSeconds: 600
};
const account: PlatformAdminMfaAccount = {
  id: accountId,
  email: "admin@example.org",
  displayName: "Platform Admin",
  role: "platform_admin",
  status: "active",
  authVersion: 3,
  emailVerifiedAt: new Date("2025-01-01T00:00:00.000Z"),
  enabled: false,
  failedAttempts: 0,
  recoveryCodeHashes: []
};
const login: VerifiedLogin = {
  account: {
    id: account.id,
    email: account.email,
    fullName: account.displayName,
    role: "platform_admin",
    status: "active"
  },
  authVersion: account.authVersion
};

function createService() {
  return createPlatformAdminMfaService(
    signing,
    encryptionKey,
    {
      issue: vi.fn(async () => "signed-access-token"),
      expiresInSeconds: 600
    },
    { now: () => now }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  repository.beginPlatformAdminMfaChallenge.mockResolvedValue(true);
  repository.completePlatformAdminMfaEnrollment.mockResolvedValue(true);
  repository.completePlatformAdminMfaLogin.mockResolvedValue(true);
  repository.recordPlatformAdminMfaFailure.mockResolvedValue(undefined);
  repository.findPlatformAdminMfaAccount.mockResolvedValue(account);
});

describe("Platform Admin MFA service", () => {
  it("requires enrollment before issuing the first Platform Admin access token", async () => {
    const service = createService();
    const challenge = await service.begin(login);
    const persistedChallenge = repository.beginPlatformAdminMfaChallenge.mock
      .calls[0]?.[0] as PlatformAdminMfaChallenge | undefined;

    expect(challenge.mfaRequired).toBe(true);
    expect(challenge.setupRequired).toBe(true);
    expect(challenge.authenticatorSecret).toBeDefined();
    expect(persistedChallenge?.pendingSecretEncrypted).toBeDefined();
    expect(
      decryptTotpSecret(
        persistedChallenge?.pendingSecretEncrypted ?? "",
        encryptionKey
      )
    ).toBe(challenge.authenticatorSecret);

    repository.findPlatformAdminMfaAccount.mockResolvedValueOnce({
      ...account,
      challengeId: persistedChallenge?.challengeId,
      challengeExpiresAt: persistedChallenge?.expiresAt,
      pendingSecretEncrypted: persistedChallenge?.pendingSecretEncrypted
    });
    const code = createTotpCode(challenge.authenticatorSecret ?? "", now);
    const verification = await service.verify(
      challenge.challengeToken,
      code ?? ""
    );

    expect(repository.completePlatformAdminMfaEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({
        challengeId: persistedChallenge?.challengeId,
        step: Math.floor(now.getTime() / 30_000),
        recoveryCodeHashes: expect.arrayContaining([expect.any(String)])
      })
    );
    expect(verification.accessToken).toBe("signed-access-token");
    expect(verification.account.role).toBe("platform_admin");
    expect(verification).not.toHaveProperty("authVersion");
    expect(verification.recoveryCodes).toHaveLength(10);
  });

  it("starts MFA enrollment for an active Platform Admin without email verification", async () => {
    repository.findPlatformAdminMfaAccount.mockResolvedValue({
      ...account,
      emailVerifiedAt: null
    });

    await expect(createService().begin(login)).resolves.toMatchObject({
      mfaRequired: true,
      setupRequired: true
    });
  });

  it("requires a fresh TOTP for an enrolled account and consumes the challenge", async () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const enabledAccount = {
      ...account,
      enabled: true,
      secretEncrypted: encryptTotpSecret(secret, encryptionKey)
    };
    repository.findPlatformAdminMfaAccount.mockResolvedValue(enabledAccount);
    const service = createService();
    const challenge = await service.begin(login);
    const persistedChallenge = repository.beginPlatformAdminMfaChallenge.mock
      .calls[0]?.[0] as PlatformAdminMfaChallenge | undefined;

    repository.findPlatformAdminMfaAccount.mockResolvedValueOnce({
      ...enabledAccount,
      challengeId: persistedChallenge?.challengeId,
      challengeExpiresAt: persistedChallenge?.expiresAt
    });
    const code = createTotpCode(secret, now);
    const verification = await service.verify(
      challenge.challengeToken,
      code ?? ""
    );

    expect(repository.completePlatformAdminMfaLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        challengeId: persistedChallenge?.challengeId,
        step: Math.floor(now.getTime() / 30_000)
      })
    );
    expect(verification).not.toHaveProperty("recoveryCodes");
    expect(verification.account.email).toBe(account.email);
  });

  it("records invalid codes and denies an account already in lockout", async () => {
    const service = createService();
    const challenge = await service.begin(login);
    const persistedChallenge = repository.beginPlatformAdminMfaChallenge.mock
      .calls[0]?.[0] as PlatformAdminMfaChallenge | undefined;
    repository.findPlatformAdminMfaAccount.mockResolvedValueOnce({
      ...account,
      challengeId: persistedChallenge?.challengeId,
      challengeExpiresAt: persistedChallenge?.expiresAt,
      pendingSecretEncrypted: persistedChallenge?.pendingSecretEncrypted
    });

    await expect(
      service.verify(challenge.challengeToken, "invalid-code")
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(repository.recordPlatformAdminMfaFailure).toHaveBeenCalledWith(
      account.id,
      persistedChallenge?.challengeId,
      now
    );
    expect(repository.completePlatformAdminMfaEnrollment).not.toHaveBeenCalled();

    repository.findPlatformAdminMfaAccount.mockResolvedValueOnce({
      ...account,
      failedAttempts: 5,
      lockedUntil: new Date(now.getTime() + 60_000)
    });
    await expect(service.begin(login)).rejects.toMatchObject({
      statusCode: 429
    });
  });

  it("allows a stored recovery code once and only stores its keyed hash", async () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const recoveryCode = "Q2H7V6W4Z9K3M8P1";
    const enabledAccount = {
      ...account,
      enabled: true,
      secretEncrypted: encryptTotpSecret(secret, encryptionKey),
      recoveryCodeHashes: [hashRecoveryCode(recoveryCode, encryptionKey)]
    };
    repository.findPlatformAdminMfaAccount.mockResolvedValue(enabledAccount);
    const service = createService();
    const challenge = await service.begin(login);
    const persistedChallenge = repository.beginPlatformAdminMfaChallenge.mock
      .calls[0]?.[0] as PlatformAdminMfaChallenge | undefined;

    repository.findPlatformAdminMfaAccount.mockResolvedValueOnce({
      ...enabledAccount,
      challengeId: persistedChallenge?.challengeId,
      challengeExpiresAt: persistedChallenge?.expiresAt
    });
    await service.verify(challenge.challengeToken, recoveryCode);

    expect(repository.completePlatformAdminMfaLogin).toHaveBeenCalledWith(
      expect.objectContaining({
        recoveryCodeHash: hashRecoveryCode(recoveryCode, encryptionKey)
      })
    );
  });
});
