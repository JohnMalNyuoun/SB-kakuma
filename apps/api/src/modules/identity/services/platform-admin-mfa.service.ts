import { randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type {
  LoginAccount,
  PlatformAdminMfaLoginChallenge,
  PlatformAdminMfaVerificationResult
} from "@skillbridge/shared";
import type { JwtSigningConfiguration } from "../../../config/jwt.js";
import { HttpError } from "../../../middleware/errors.js";
import type { AccessTokenService } from "./access-token.service.js";
import type { VerifiedLogin } from "./login.service.js";
import {
  beginPlatformAdminMfaChallenge,
  completePlatformAdminMfaEnrollment,
  completePlatformAdminMfaLogin,
  findPlatformAdminMfaAccount,
  recordPlatformAdminMfaFailure
} from "../repositories/platform-admin-mfa.repository.js";
import {
  createAuthenticatorUri,
  createRecoveryCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode
} from "./platform-admin-mfa.crypto.js";

const MFA_CHALLENGE_SECONDS = 5 * 60;
const MFA_RECOVERY_CODE_COUNT = 10;

export interface PlatformAdminMfaService {
  begin(login: VerifiedLogin): Promise<PlatformAdminMfaLoginChallenge>;
  verify(
    challengeToken: string,
    code: string
  ): Promise<PlatformAdminMfaVerificationResult>;
}

function invalidMfaChallenge(): HttpError {
  return new HttpError(
    401,
    "UNAUTHORIZED",
    "Platform Admin verification failed."
  );
}

function tooManyMfaAttempts(): HttpError {
  return new HttpError(
    429,
    "TOO_MANY_REQUESTS",
    "Platform Admin verification is temporarily locked. Try again later."
  );
}

function safeLoginAccount(account: {
  id: string;
  email: string;
  displayName: string;
  role: "platform_admin";
  status: "active";
}): LoginAccount {
  return {
    id: account.id,
    email: account.email,
    fullName: account.displayName,
    role: account.role,
    status: account.status
  };
}

function isValidChallengePayload(
  payload: Record<string, unknown>,
  protectedHeader: Record<string, unknown>,
  configuration: JwtSigningConfiguration,
  now: Date
): payload is Record<string, unknown> & {
  sub: string;
  av: number;
  jti: string;
  iat: number;
  exp: number;
} {
  const allowedClaims = new Set([
    "iss",
    "aud",
    "sub",
    "av",
    "jti",
    "purpose",
    "iat",
    "exp"
  ]);
  const nowSeconds = Math.floor(now.getTime() / 1000);
  return (
    protectedHeader.alg === "HS256" &&
    protectedHeader.typ === "JWT" &&
    protectedHeader.kid === configuration.keyId &&
    payload.iss === configuration.issuer &&
    payload.aud === configuration.audience &&
    payload.purpose === "platform_admin_mfa" &&
    typeof payload.sub === "string" &&
    /^[a-f\d]{24}$/i.test(payload.sub) &&
    typeof payload.av === "number" &&
    Number.isSafeInteger(payload.av) &&
    payload.av >= 0 &&
    typeof payload.jti === "string" &&
    /^[A-Za-z0-9_-]{32}$/.test(payload.jti) &&
    typeof payload.iat === "number" &&
    Number.isSafeInteger(payload.iat) &&
    payload.iat <= nowSeconds + 5 &&
    typeof payload.exp === "number" &&
    Number.isSafeInteger(payload.exp) &&
    payload.exp > nowSeconds &&
    payload.exp - payload.iat <= MFA_CHALLENGE_SECONDS &&
    Object.keys(payload).every((claim) => allowedClaims.has(claim))
  );
}

export function createPlatformAdminMfaService(
  signing: JwtSigningConfiguration,
  encryptionKey: Uint8Array,
  accessTokenService: AccessTokenService,
  options: {
    allowUnverifiedLocalDevelopment?: boolean;
    now?: () => Date;
  } = {}
): PlatformAdminMfaService {
  if (encryptionKey.byteLength !== 32) {
    throw new Error("Platform Admin MFA encryption key is invalid.");
  }
  const signingKey = new Uint8Array(signing.secret);
  const now = options.now ?? (() => new Date());

  return {
    begin: async (login) => {
      if (
        login.account.role !== "platform_admin" ||
        login.account.status !== "active"
      ) {
        throw invalidMfaChallenge();
      }

      const currentTime = now();
      const account = await findPlatformAdminMfaAccount(login.account.id);
      if (
        !account ||
        account.role !== "platform_admin" ||
        account.status !== "active" ||
        account.authVersion !== login.authVersion
      ) {
        throw invalidMfaChallenge();
      }

      if (
        account.lockedUntil &&
        account.lockedUntil.getTime() > currentTime.getTime()
      ) {
        throw tooManyMfaAttempts();
      }
      if (account.failedAttempts >= 5 && !account.lockedUntil) {
        throw tooManyMfaAttempts();
      }

      const setupRequired = !account.enabled;
      const secret = setupRequired
        ? generateTotpSecret()
        : undefined;
      const challengeId = randomBytes(24).toString("base64url");
      const expiresAt = new Date(
        currentTime.getTime() + MFA_CHALLENGE_SECONDS * 1000
      );
      const pendingSecretEncrypted = secret
        ? encryptTotpSecret(secret, encryptionKey)
        : undefined;
      const started = await beginPlatformAdminMfaChallenge(
        {
          accountId: account.id,
          authVersion: account.authVersion,
          challengeId,
          expiresAt,
          now: currentTime,
          failedAttempts: account.failedAttempts,
          ...(pendingSecretEncrypted ? { pendingSecretEncrypted } : {})
        },
        setupRequired,
        account.lockedUntil !== undefined &&
          account.lockedUntil.getTime() <= currentTime.getTime()
      );
      if (!started) {
        throw invalidMfaChallenge();
      }

      const issuedAt = Math.floor(currentTime.getTime() / 1000);
      const challengeToken = await new SignJWT({
        av: account.authVersion,
        purpose: "platform_admin_mfa"
      })
        .setProtectedHeader({
          alg: "HS256",
          typ: "JWT",
          kid: signing.keyId
        })
        .setIssuer(signing.issuer)
        .setAudience(signing.audience)
        .setSubject(account.id)
        .setJti(challengeId)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + MFA_CHALLENGE_SECONDS)
        .sign(signingKey);

      return {
        mfaRequired: true,
        challengeToken,
        setupRequired,
        ...(secret
          ? {
              authenticatorSecret: secret,
              authenticatorUri: createAuthenticatorUri(account.email, secret)
            }
          : {})
      };
    },
    verify: async (challengeToken, code) => {
      const currentTime = now();
      let payload: Record<string, unknown>;
      let protectedHeader: Record<string, unknown>;
      try {
        const verified = await jwtVerify(
          challengeToken,
          signingKey,
          {
            algorithms: ["HS256"],
            issuer: signing.issuer,
            audience: signing.audience,
            currentDate: currentTime
          }
        );
        payload = verified.payload;
        protectedHeader = verified.protectedHeader;
      } catch {
        throw invalidMfaChallenge();
      }

      if (!isValidChallengePayload(payload, protectedHeader, signing, currentTime)) {
        throw invalidMfaChallenge();
      }

      const account = await findPlatformAdminMfaAccount(payload.sub);
      if (
        !account ||
        account.role !== "platform_admin" ||
        account.status !== "active" ||
        account.authVersion !== payload.av ||
        account.challengeId !== payload.jti ||
        !account.challengeExpiresAt ||
        account.challengeExpiresAt.getTime() <= currentTime.getTime() ||
        account.failedAttempts >= 5 ||
        (account.lockedUntil &&
          account.lockedUntil.getTime() > currentTime.getTime())
      ) {
        throw invalidMfaChallenge();
      }

      const setupRequired = !account.enabled;
      const encryptedSecret = setupRequired
        ? account.pendingSecretEncrypted
        : account.secretEncrypted;
      if (!encryptedSecret) {
        throw invalidMfaChallenge();
      }

      const secret = decryptTotpSecret(encryptedSecret, encryptionKey);
      const matchedStep = verifyTotpCode(secret, code, currentTime);
      const isFreshTotp =
        matchedStep !== undefined &&
        (account.lastUsedStep === undefined ||
          matchedStep > account.lastUsedStep);
      const recoveryCodeHash =
        !setupRequired && !isFreshTotp
          ? hashRecoveryCode(code, encryptionKey)
          : undefined;
      const isRecoveryCode =
        recoveryCodeHash !== undefined &&
        account.recoveryCodeHashes.includes(recoveryCodeHash);

      if (!isFreshTotp && !isRecoveryCode) {
        await recordPlatformAdminMfaFailure(
          account.id,
          payload.jti,
          currentTime
        );
        throw invalidMfaChallenge();
      }

      const recoveryCodes = setupRequired
        ? Array.from(
            { length: MFA_RECOVERY_CODE_COUNT },
            createRecoveryCode
          )
        : undefined;
      const persisted =
        setupRequired && matchedStep !== undefined
          ? await completePlatformAdminMfaEnrollment({
              account,
              challengeId: payload.jti,
              now: currentTime,
              step: matchedStep,
              secretEncrypted: encryptedSecret,
              recoveryCodeHashes: (recoveryCodes ?? []).map((recoveryCode) =>
                hashRecoveryCode(recoveryCode, encryptionKey)
              )
            })
          : await completePlatformAdminMfaLogin({
              account,
              challengeId: payload.jti,
              now: currentTime,
              ...(isFreshTotp && matchedStep !== undefined
                ? { step: matchedStep }
                : {}),
              ...(isRecoveryCode && recoveryCodeHash
                ? { recoveryCodeHash }
                : {})
            });
      if (!persisted) {
        await recordPlatformAdminMfaFailure(
          account.id,
          payload.jti,
          currentTime
        );
        throw invalidMfaChallenge();
      }

      const authVersion = account.authVersion + (setupRequired ? 1 : 0);
      const verifiedLogin: VerifiedLogin = {
        account: safeLoginAccount({
          id: account.id,
          email: account.email,
          displayName: account.displayName,
          role: "platform_admin",
          status: "active"
        }),
        authVersion
      };
      return {
        accessToken: await accessTokenService.issue(verifiedLogin),
        tokenType: "Bearer",
        expiresInSeconds: accessTokenService.expiresInSeconds,
        account: verifiedLogin.account,
        ...(recoveryCodes ? { recoveryCodes } : {})
      };
    }
  };
}
