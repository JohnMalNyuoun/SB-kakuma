import { z } from "zod";
import { isIP } from "node:net";

const corsOriginSchema = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.pathname === "/" && !url.search && !url.hash;
  }, "CORS origins must not contain a path, query, or fragment.");

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const mongoUriSchema = z
  .string()
  .trim()
  .regex(/^mongodb(?:\+srv)?:\/\/.+$/, "Must be a MongoDB connection URI.");

const DEMO_DATABASE_NAME = "skillbridge2_demo";
export const SKILLBRIDGE_DATABASE_NAME = "SkillBridge2";
const LOCAL_DEVELOPMENT_DATABASE_NAME = SKILLBRIDGE_DATABASE_NAME;

function getMongoDatabaseName(uri: string): string | undefined {
  try {
    const databasePath = new URL(uri).pathname.replace(/^\/+/, "");
    return databasePath ? decodeURIComponent(databasePath) : undefined;
  } catch {
    return undefined;
  }
}

function getMongoUriHost(uri: string): string | undefined {
  if (!uri.startsWith("mongodb://")) {
    return undefined;
  }

  const authority = uri.slice("mongodb://".length).split(/[/?#]/, 1)[0];
  if (!authority) {
    return undefined;
  }

  const hostList = authority.slice(authority.lastIndexOf("@") + 1);
  if (hostList.includes(",")) {
    return undefined;
  }

  try {
    return new URL(`http://${hostList}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function isLoopbackMongoHost(host: string | undefined): boolean {
  if (!host) {
    return false;
  }

  const normalizedHost = host.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    normalizedHost === "localhost" ||
    normalizedHost === "127.0.0.1" ||
    (isIP(normalizedHost) === 6 && normalizedHost === "::1")
  );
}

function isLocalDevelopmentOrigin(origin: string): boolean {
  const url = new URL(origin);
  return (
    url.protocol === "http:" &&
    origin === url.origin &&
    !url.username &&
    !url.password &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  );
}

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production", "demo"])
    .default("development"),
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: mongoUriSchema.optional(),
  DEMO_MONGODB_URI: mongoUriSchema.optional(),
  DEMO_DATABASE_NAME: optionalTrimmedString,
  DEMO_WEB_APP_ORIGIN: optionalTrimmedString,
  CORS_ORIGIN: z
    .string()
    .default("http://localhost:5173")
    .transform((value) => value.split(",").map((origin) => origin.trim()))
    .pipe(z.array(corsOriginSchema).min(1)),
  AUTHENTICATION_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  JWT_SIGNING_SECRET: z
    .string()
    .max(256)
    .optional()
    .transform((value) => value?.trim() || undefined),
  PLATFORM_ADMIN_MFA_ENCRYPTION_KEY: optionalTrimmedString,
  DEMO_JWT_SIGNING_SECRET: z
    .string()
    .max(256)
    .optional()
    .transform((value) => value?.trim() || undefined),
  JWT_ISSUER: z
    .string()
    .trim()
    .url()
    .default("https://api.skillbridge.example"),
  JWT_AUDIENCE: z.string().trim().min(1).max(255).default("skillbridge-api"),
  JWT_KEY_ID: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{1,64}$/)
    .default("skillbridge-hs256-v1"),
  JWT_ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(600)
    .default(600),
  RESEND_API_KEY: optionalTrimmedString,
  RESEND_FROM: optionalTrimmedString,
  WEB_APP_ORIGIN: optionalTrimmedString
}).superRefine((config, context) => {
  if (config.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY) {
    const key = Buffer.from(
      config.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY,
      "base64url"
    );
    if (
      key.byteLength !== 32 ||
      key.toString("base64url") !== config.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY
    ) {
      context.addIssue({
        code: "custom",
        path: ["PLATFORM_ADMIN_MFA_ENCRYPTION_KEY"],
        message:
          "must be canonical base64url encoding of exactly 32 cryptographically random bytes."
      });
    }
  }

  if (config.NODE_ENV === "production" && !config.AUTHENTICATION_ENABLED) {
    context.addIssue({
      code: "custom",
      path: ["AUTHENTICATION_ENABLED"],
      message: "must be true in production."
    });
  }

  if (
    config.NODE_ENV === "production" &&
    config.AUTHENTICATION_ENABLED &&
    !config.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY
  ) {
    context.addIssue({
      code: "custom",
      path: ["PLATFORM_ADMIN_MFA_ENCRYPTION_KEY"],
      message:
        "is required when authentication is enabled in production."
    });
  }

  if (config.DEMO_MODE) {
    if (config.NODE_ENV !== "demo") {
      context.addIssue({
        code: "custom",
        path: ["NODE_ENV"],
        message: "must be demo when DEMO_MODE is enabled."
      });
    }
    if (!config.AUTHENTICATION_ENABLED) {
      context.addIssue({
        code: "custom",
        path: ["AUTHENTICATION_ENABLED"],
        message: "must be true when DEMO_MODE is enabled."
      });
    }
    if (config.MONGODB_URI) {
      context.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "must not be set when DEMO_MODE is enabled."
      });
    }
    if (config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS) {
      context.addIssue({
        code: "custom",
        path: ["LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS"],
        message: "local-development authentication must not be used in demo mode."
      });
    }
    if (!config.DEMO_MONGODB_URI) {
      context.addIssue({
        code: "custom",
        path: ["DEMO_MONGODB_URI"],
        message: "is required when DEMO_MODE is enabled."
      });
    } else {
      let databaseName = "";
      try {
        databaseName = decodeURIComponent(
          new URL(config.DEMO_MONGODB_URI).pathname.replace(/^\/+/, "")
        );
      } catch {
        context.addIssue({
          code: "custom",
          path: ["DEMO_MONGODB_URI"],
          message: "must contain a valid database name in its URI path."
        });
      }
      if (!config.DEMO_JWT_SIGNING_SECRET) {
        context.addIssue({
          code: "custom",
          path: ["DEMO_JWT_SIGNING_SECRET"],
          message: "is required when DEMO_MODE is enabled."
        });
      }
      if (config.JWT_SIGNING_SECRET) {
        context.addIssue({
          code: "custom",
          path: ["JWT_SIGNING_SECRET"],
          message: "production JWT settings must not be used in demo mode."
        });
      }
      if (databaseName !== DEMO_DATABASE_NAME) {
        context.addIssue({
          code: "custom",
          path: ["DEMO_MONGODB_URI"],
          message: `must target the dedicated ${DEMO_DATABASE_NAME} database.`
        });
      }
    }
    if (config.DEMO_DATABASE_NAME !== DEMO_DATABASE_NAME) {
      context.addIssue({
        code: "custom",
        path: ["DEMO_DATABASE_NAME"],
        message: `must be ${DEMO_DATABASE_NAME}.`
      });
    }
    if (!config.DEMO_WEB_APP_ORIGIN) {
      context.addIssue({
        code: "custom",
        path: ["DEMO_WEB_APP_ORIGIN"],
        message: "is required when DEMO_MODE is enabled."
      });
    }
    if (
      config.RESEND_API_KEY ||
      config.RESEND_FROM ||
      config.WEB_APP_ORIGIN
    ) {
      context.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "real email settings must not be configured in demo mode."
      });
    }
  } else {
    if (config.NODE_ENV === "demo") {
      context.addIssue({
        code: "custom",
        path: ["DEMO_MODE"],
        message: "must be true when NODE_ENV is demo."
      });
    }
    if (!config.MONGODB_URI) {
      context.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "is required outside demo mode."
      });
    }
    if (config.DEMO_MONGODB_URI || config.DEMO_DATABASE_NAME || config.DEMO_WEB_APP_ORIGIN) {
      context.addIssue({
        code: "custom",
        path: ["DEMO_MODE"],
        message: "demo-specific settings require DEMO_MODE=true."
      });
    }
    if (config.DEMO_JWT_SIGNING_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["DEMO_JWT_SIGNING_SECRET"],
        message: "must be used only when DEMO_MODE is enabled."
      });
    }
  }

  if (config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS) {
    if (config.NODE_ENV !== "development") {
      context.addIssue({
        code: "custom",
        path: ["LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS"],
        message: "is allowed only when NODE_ENV=development."
      });
    }
    if (config.DEMO_MODE) {
      context.addIssue({
        code: "custom",
        path: ["LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS"],
        message: "must not be enabled when DEMO_MODE=true."
      });
    }
    if (!config.AUTHENTICATION_ENABLED) {
      context.addIssue({
        code: "custom",
        path: ["AUTHENTICATION_ENABLED"],
        message:
          "must be true when local-development authentication is enabled."
      });
    }
    if (!config.MONGODB_URI) {
      context.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "is required when local-development authentication is enabled."
      });
    } else if (
      getMongoDatabaseName(config.MONGODB_URI) !==
      LOCAL_DEVELOPMENT_DATABASE_NAME
    ) {
      context.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: `must target the existing ${LOCAL_DEVELOPMENT_DATABASE_NAME} database when local-development authentication is enabled.`
      });
    }

    if (
      config.CORS_ORIGIN.length !== 1 ||
      !config.CORS_ORIGIN.every(isLocalDevelopmentOrigin)
    ) {
      context.addIssue({
        code: "custom",
        path: ["CORS_ORIGIN"],
        message:
          "must contain exactly one HTTP origin on localhost or 127.0.0.1 in local-development authentication mode."
      });
    }
  }

  const resendSettings = [
    config.RESEND_API_KEY,
    config.RESEND_FROM,
    config.WEB_APP_ORIGIN
  ];
  if (resendSettings.some(Boolean) && !resendSettings.every(Boolean)) {
    context.addIssue({
      code: "custom",
      path: ["RESEND_API_KEY"],
      message:
        "RESEND_API_KEY, RESEND_FROM, and WEB_APP_ORIGIN must be configured together."
    });
  }

  if (config.RESEND_API_KEY && config.RESEND_API_KEY.length > 512) {
    context.addIssue({
      code: "custom",
      path: ["RESEND_API_KEY"],
      message: "must not exceed 512 characters."
    });
  }
  if (config.RESEND_FROM && config.RESEND_FROM.length > 320) {
    context.addIssue({
      code: "custom",
      path: ["RESEND_FROM"],
      message: "must not exceed 320 characters."
    });
  }
  if (config.WEB_APP_ORIGIN) {
    let origin: URL;
    try {
      origin = new URL(config.WEB_APP_ORIGIN);
    } catch {
      context.addIssue({
        code: "custom",
        path: ["WEB_APP_ORIGIN"],
        message: "must be a valid origin URL."
      });
      origin = new URL("http://localhost");
    }

    if (
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password ||
      (origin.protocol !== "http:" && origin.protocol !== "https:") ||
      ((config.NODE_ENV === "production" || config.NODE_ENV === "demo") &&
        origin.protocol !== "https:" &&
        origin.hostname !== "localhost" &&
        origin.hostname !== "127.0.0.1")
    ) {
      context.addIssue({
        code: "custom",
        path: ["WEB_APP_ORIGIN"],
        message:
          "must be an origin without a path, query, or fragment; production and demo hosts must use HTTPS."
      });
    }
  }

  if (config.DEMO_WEB_APP_ORIGIN) {
    let origin: URL;
    try {
      origin = new URL(config.DEMO_WEB_APP_ORIGIN);
    } catch {
      context.addIssue({
        code: "custom",
        path: ["DEMO_WEB_APP_ORIGIN"],
        message: "must be a valid origin URL."
      });
      origin = new URL("http://localhost");
    }
    if (
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password ||
      (origin.protocol !== "http:" && origin.protocol !== "https:") ||
      (config.NODE_ENV === "demo" &&
        origin.protocol !== "https:" &&
        origin.hostname !== "localhost" &&
        origin.hostname !== "127.0.0.1")
    ) {
      context.addIssue({
        code: "custom",
        path: ["DEMO_WEB_APP_ORIGIN"],
        message: "must be an origin without a path, query, or fragment; demo hosts must use HTTPS."
      });
    }
  }

  if (!config.AUTHENTICATION_ENABLED) {
    return;
  }

  const jwtSigningSecret = config.DEMO_MODE
    ? config.DEMO_JWT_SIGNING_SECRET
    : config.JWT_SIGNING_SECRET;
  if (!jwtSigningSecret) {
    context.addIssue({
      code: "custom",
      path: [config.DEMO_MODE ? "DEMO_JWT_SIGNING_SECRET" : "JWT_SIGNING_SECRET"],
      message: "is required when authentication is enabled."
    });
    return;
  }

  const secretBytes = Buffer.from(jwtSigningSecret, "base64url");
  const isCanonicalBase64Url =
    secretBytes.toString("base64url") === jwtSigningSecret;
  const hasEnoughDistinctBytes = new Set(secretBytes).size >= 16;
  if (
    !isCanonicalBase64Url ||
    secretBytes.byteLength < 32 ||
    secretBytes.byteLength > 128 ||
    !hasEnoughDistinctBytes
  ) {
    context.addIssue({
      code: "custom",
      path: [config.DEMO_MODE ? "DEMO_JWT_SIGNING_SECRET" : "JWT_SIGNING_SECRET"],
      message:
        "must be canonical base64url encoding of at least 32 cryptographically random bytes."
    });
  }
});

export type AppConfig = z.infer<typeof environmentSchema>;

export interface DatabaseConnectionConfig {
  uri: string;
  databaseName?: string;
}

export function getDatabaseConnectionConfig(
  config: AppConfig
): DatabaseConnectionConfig {
  if (config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS) {
    if (!config.MONGODB_URI) {
      throw new ConfigurationError(
        "MONGODB_URI is required when local-development authentication is enabled."
      );
    }
    if (
      getMongoDatabaseName(config.MONGODB_URI) !==
      LOCAL_DEVELOPMENT_DATABASE_NAME
    ) {
      throw new ConfigurationError(
        `MONGODB_URI must target the existing ${LOCAL_DEVELOPMENT_DATABASE_NAME} database when local-development authentication is enabled.`
      );
    }
    return {
      uri: config.MONGODB_URI,
      databaseName: LOCAL_DEVELOPMENT_DATABASE_NAME
    };
  }

  if (config.DEMO_MODE) {
    if (!config.DEMO_MONGODB_URI) {
      throw new ConfigurationError(
        "DEMO_MONGODB_URI is required when DEMO_MODE is enabled."
      );
    }
    if (config.DEMO_DATABASE_NAME !== DEMO_DATABASE_NAME) {
      throw new ConfigurationError(
        `DEMO_DATABASE_NAME must be ${DEMO_DATABASE_NAME}.`
      );
    }
    return {
      uri: config.DEMO_MONGODB_URI,
      databaseName: DEMO_DATABASE_NAME
    };
  }

  if (!config.MONGODB_URI) {
    throw new ConfigurationError("MONGODB_URI is required outside demo mode.");
  }
  return { uri: config.MONGODB_URI };
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export function assertMongoUriTargetsSkillBridgeDatabase(uri: string): void {
  if (getMongoDatabaseName(uri) !== SKILLBRIDGE_DATABASE_NAME) {
    throw new ConfigurationError(
      `MONGODB_URI must target the existing ${SKILLBRIDGE_DATABASE_NAME} database.`
    );
  }
}

export function assertMongoUriTargetsLocalSkillBridgeDatabase(
  uri: string
): void {
  if (!isLoopbackMongoHost(getMongoUriHost(uri))) {
    throw new ConfigurationError(
      "MONGODB_URI must use a loopback MongoDB host for local-development authentication."
    );
  }
  assertMongoUriTargetsSkillBridgeDatabase(uri);
}

export function assertMongoHostIsLoopback(host: string | undefined): void {
  if (!isLoopbackMongoHost(host)) {
    throw new ConfigurationError(
      "Local-development authentication requires a loopback MongoDB connection."
    );
  }
}

export function assertSkillBridgeDatabaseName(
  databaseName: string | undefined
): void {
  if (databaseName !== SKILLBRIDGE_DATABASE_NAME) {
    throw new ConfigurationError(
      `This operation is permitted only on the existing ${SKILLBRIDGE_DATABASE_NAME} database.`
    );
  }
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = environmentSchema.safeParse(environment);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
      .join("; ");
    throw new ConfigurationError(
      `Invalid API configuration: ${issues}. Set required values in apps/api/.env using .env.example as a guide.`
    );
  }

  return result.data;
}
