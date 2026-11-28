import pino from "pino";

const sensitiveFieldNames = [
  "authorization",
  "Authorization",
  "cookie",
  "Cookie",
  "set-cookie",
  "Set-Cookie",
  "password",
  "passwordHash",
  "password_hash",
  "currentPassword",
  "newPassword",
  "accessToken",
  "access_token",
  "refreshToken",
  "refresh_token",
  "token",
  "secret",
  "PLATFORM_ADMIN_MFA_ENCRYPTION_KEY",
  "platformAdminMfaSecretEncrypted",
  "platformAdminMfaPendingSecretEncrypted",
  "platformAdminMfaRecoveryCodeHashes",
  "authenticatorSecret",
  "authenticatorUri",
  "challengeToken",
  "recoveryCodes",
  "clientSecret",
  "client_secret",
  "apiKey",
  "api_key",
  "privateKey",
  "private_key",
  "signingKey",
  "signing_key",
  "signingSecret",
  "signing_secret",
  "jwtSecret",
  "jwt_secret",
  "JWT_SIGNING_SECRET",
  "jwtSigningSecret",
  "jwt_signing_secret",
  "sessionToken",
  "session_token",
  "bearerToken",
  "bearer_token",
  "idToken",
  "id_token",
  "verificationToken",
  "verification_token",
  "resetToken",
  "reset_token",
  "oneTimeToken",
  "one_time_token",
  "credential",
  "credentials",
  "MONGODB_URI",
  "mongodbUri",
  "mongodb_uri",
  "mongoUri",
  "mongo_uri",
  "connectionString",
  "connection_string",
  "databaseUrl",
  "database_url",
  "dsn"
];

const redactedPaths = [
  "headers",
  "req.headers",
  "res.headers",
  "*.headers",
  ...sensitiveFieldNames.flatMap((name) => [name, `*.${name}`])
];

export function serializeSafeError(error: unknown): { type: string } {
  if (error instanceof SyntaxError) {
    return { type: "SyntaxError" };
  }

  if (error instanceof Error) {
    return { type: "Error" };
  }

  return { type: "UnknownError" };
}

export function createLogger(
  environment: string | undefined,
  destination?: pino.DestinationStream
): pino.Logger {
  return pino(
    {
      level: environment === "test" ? "silent" : "info",
      redact: {
        paths: redactedPaths,
        censor: "[REDACTED]"
      },
      serializers: {
        err: serializeSafeError
      }
    },
    destination
  );
}
