import { ACCOUNT_ROLES } from "@skillbridge/shared";
import { jwtVerify } from "jose";
import type { JwtSigningConfiguration } from "../../../config/jwt.js";

export interface VerifiedAccessTokenClaims {
  subject: string;
  role: (typeof ACCOUNT_ROLES)[number];
  authVersion: number;
}

export type AccessTokenVerifier = (
  token: string
) => Promise<VerifiedAccessTokenClaims>;

export class AccessTokenVerificationError extends Error {
  constructor() {
    super("Access token is invalid.");
    this.name = "AccessTokenVerificationError";
  }
}

function isAccountRole(value: unknown): value is (typeof ACCOUNT_ROLES)[number] {
  return ACCOUNT_ROLES.some((role) => role === value);
}

export function createAccessTokenVerifier(
  configuration: JwtSigningConfiguration,
  now: () => number = Date.now
): AccessTokenVerifier {
  const secret = new Uint8Array(configuration.secret);

  return async (token) => {
    try {
      const currentTime = now();
      const { payload, protectedHeader } = await jwtVerify(token, secret, {
        algorithms: ["HS256"],
        issuer: configuration.issuer,
        audience: configuration.audience,
        currentDate: new Date(currentTime),
        clockTolerance: 5
      });

      const allowedClaims = new Set([
        "iss",
        "aud",
        "sub",
        "role",
        "av",
        "iat",
        "exp"
      ]);
      const currentTimeSeconds = Math.floor(currentTime / 1000);
      const maximumLifetime = Math.min(
        configuration.expiresInSeconds,
        600
      );

      if (
        protectedHeader.alg !== "HS256" ||
        protectedHeader.typ !== "JWT" ||
        protectedHeader.kid !== configuration.keyId ||
        payload.iss !== configuration.issuer ||
        payload.aud !== configuration.audience ||
        typeof payload.sub !== "string" ||
        payload.sub.length === 0 ||
        !isAccountRole(payload.role) ||
        typeof payload.av !== "number" ||
        !Number.isSafeInteger(payload.av) ||
        payload.av < 0 ||
        typeof payload.iat !== "number" ||
        !Number.isSafeInteger(payload.iat) ||
        payload.iat < 0 ||
        payload.iat > currentTimeSeconds + 5 ||
        typeof payload.exp !== "number" ||
        !Number.isSafeInteger(payload.exp) ||
        payload.exp <= currentTimeSeconds ||
        payload.exp <= payload.iat ||
        payload.exp - payload.iat > maximumLifetime ||
        Object.keys(payload).some((claim) => !allowedClaims.has(claim))
      ) {
        throw new AccessTokenVerificationError();
      }

      return {
        subject: payload.sub,
        role: payload.role,
        authVersion: payload.av
      };
    } catch {
      throw new AccessTokenVerificationError();
    }
  };
}
