import type { AppConfig } from "./env.js";
import { ConfigurationError } from "./env.js";

export interface JwtSigningConfiguration {
  secret: Uint8Array;
  issuer: string;
  audience: string;
  keyId: string;
  expiresInSeconds: number;
}

export function createJwtSigningConfiguration(
  config: AppConfig
): JwtSigningConfiguration {
  if (!config.AUTHENTICATION_ENABLED || !config.JWT_SIGNING_SECRET) {
    throw new ConfigurationError(
      "JWT signing configuration is required when authentication is enabled."
    );
  }

  const secret = Buffer.from(config.JWT_SIGNING_SECRET, "base64url");
  if (
    secret.byteLength < 32 ||
    secret.byteLength > 128 ||
    secret.toString("base64url") !== config.JWT_SIGNING_SECRET ||
    new Set(secret).size < 16
  ) {
    throw new ConfigurationError("JWT signing secret is invalid.");
  }

  return {
    secret,
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    keyId: config.JWT_KEY_ID,
    expiresInSeconds: config.JWT_ACCESS_TOKEN_TTL_SECONDS
  };
}
