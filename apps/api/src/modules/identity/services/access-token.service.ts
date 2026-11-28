import { ACCOUNT_ROLES } from "@skillbridge/shared";
import { SignJWT } from "jose";
import type { JwtSigningConfiguration } from "../../../config/jwt.js";
import type { VerifiedLogin } from "./login.service.js";

export interface AccessTokenService {
  issue(login: VerifiedLogin): Promise<string>;
  expiresInSeconds: number;
}

function assertTokenEligibleAccount(login: VerifiedLogin): void {
  if (
    !login.account.id ||
    !ACCOUNT_ROLES.includes(login.account.role) ||
    !Number.isSafeInteger(login.authVersion) ||
    login.authVersion < 0 ||
    (login.account.status !== "pending_verification" &&
      login.account.status !== "active")
  ) {
    throw new Error("Account is not eligible for access-token issuance.");
  }
}

export function createAccessTokenService(
  configuration: JwtSigningConfiguration,
  now: () => number = Date.now
): AccessTokenService {
  const secret = new Uint8Array(configuration.secret);

  return {
    expiresInSeconds: configuration.expiresInSeconds,
    issue: async (login) => {
      assertTokenEligibleAccount(login);
      const issuedAt = Math.floor(now() / 1000);
      const expiresAt = issuedAt + configuration.expiresInSeconds;

      return new SignJWT({
        role: login.account.role,
        av: login.authVersion
      })
        .setProtectedHeader({
          alg: "HS256",
          typ: "JWT",
          kid: configuration.keyId
        })
        .setIssuer(configuration.issuer)
        .setAudience(configuration.audience)
        .setSubject(login.account.id)
        .setIssuedAt(issuedAt)
        .setExpirationTime(expiresAt)
        .sign(secret);
    }
  };
}
