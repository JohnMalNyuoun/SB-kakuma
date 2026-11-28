import type { DatabaseConnectionConfig } from "./env.js";

export const DEMO_ACCOUNT_DATABASE_NAME = "skillbridge2_demo";

export class DemoAccountConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoAccountConfigurationError";
  }
}

function isStrongBase64UrlSecret(value: string): boolean {
  const bytes = Buffer.from(value, "base64url");
  return (
    bytes.toString("base64url") === value &&
    bytes.byteLength >= 32 &&
    bytes.byteLength <= 128 &&
    new Set(bytes).size >= 16
  );
}

export function getDemoAccountDatabaseConfig(
  environment: NodeJS.ProcessEnv = process.env
): DatabaseConnectionConfig {
  if (environment.NODE_ENV === "production") {
    throw new DemoAccountConfigurationError(
      "Local demo account creation cannot run in production."
    );
  }

  if (environment.DEMO_DATABASE_NAME !== DEMO_ACCOUNT_DATABASE_NAME) {
    throw new DemoAccountConfigurationError(
      `Set DEMO_DATABASE_NAME=${DEMO_ACCOUNT_DATABASE_NAME}.`
    );
  }

  if (environment.AUTHENTICATION_ENABLED !== "true") {
    throw new DemoAccountConfigurationError(
      "Set AUTHENTICATION_ENABLED=true before creating accounts."
    );
  }

  const uri = environment.DEMO_MONGODB_URI?.trim();
  if (!uri || !/^mongodb(?:\+srv)?:\/\/.+$/.test(uri)) {
    throw new DemoAccountConfigurationError(
      "Set DEMO_MONGODB_URI to the isolated demo MongoDB database."
    );
  }

  let uriDatabaseName: string;
  try {
    const parsedUri = new URL(uri);
    if (!parsedUri.hostname) {
      throw new Error("Missing MongoDB host.");
    }
    uriDatabaseName = decodeURIComponent(
      parsedUri.pathname.replace(/^\/+/, "")
    );
  } catch {
    throw new DemoAccountConfigurationError(
      "DEMO_MONGODB_URI must be a valid MongoDB URI targeting the isolated demo database."
    );
  }

  if (uriDatabaseName !== DEMO_ACCOUNT_DATABASE_NAME) {
    throw new DemoAccountConfigurationError(
      `DEMO_MONGODB_URI must target ${DEMO_ACCOUNT_DATABASE_NAME}.`
    );
  }

  const demoJwtSecret = environment.DEMO_JWT_SIGNING_SECRET?.trim();
  if (!demoJwtSecret || !isStrongBase64UrlSecret(demoJwtSecret)) {
    throw new DemoAccountConfigurationError(
      "Set DEMO_JWT_SIGNING_SECRET to a strong base64url-encoded secret."
    );
  }

  return {
    uri,
    databaseName: DEMO_ACCOUNT_DATABASE_NAME
  };
}
