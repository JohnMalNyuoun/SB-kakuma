import { describe, expect, it } from "vitest";
import {
  assertMongoUriTargetsLocalSkillBridgeDatabase,
  assertMongoUriTargetsSkillBridgeDatabase,
  assertSkillBridgeDatabaseName,
  ConfigurationError,
  getDatabaseConnectionConfig,
  loadConfig
} from "../src/config/env.js";
import {
  DemoAccountConfigurationError,
  getDemoAccountDatabaseConfig
} from "../src/config/demo-account.js";

const testSigningSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");
const testMfaEncryptionKey = Buffer.from(
  "abcdef0123456789abcdef0123456789"
).toString("base64url");

describe("loadConfig", () => {
  it("uses safe defaults and parses comma-separated CORS origins", () => {
    const config = loadConfig({
      MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
      CORS_ORIGIN: "http://localhost:5173, https://learn.example.org"
    });

    expect(config.NODE_ENV).toBe("development");
    expect(config.PORT).toBe(3000);
    expect(config.CORS_ORIGIN).toEqual([
      "http://localhost:5173",
      "https://learn.example.org"
    ]);
    expect(config.AUTHENTICATION_ENABLED).toBe(false);
    expect(config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS).toBe(false);
    expect(config.JWT_ACCESS_TOKEN_TTL_SECONDS).toBe(600);
  });

  it("accepts a strong JWT secret when authentication is enabled", () => {
    const config = loadConfig({
      MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
      AUTHENTICATION_ENABLED: "true",
      JWT_SIGNING_SECRET: testSigningSecret
    });
    expect(config.AUTHENTICATION_ENABLED).toBe(true);
    expect(config.JWT_ISSUER).toBe("https://api.skillbridge.example");
    expect(config.JWT_ACCESS_TOKEN_TTL_SECONDS).toBe(600);
  });

  it("requires a 32-byte Platform Admin MFA encryption key in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        MONGODB_URI: "mongodb://127.0.0.1:27017/SkillBridge2"
      })
    ).toThrow(/PLATFORM_ADMIN_MFA_ENCRYPTION_KEY/);

    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        PLATFORM_ADMIN_MFA_ENCRYPTION_KEY: testMfaEncryptionKey,
        MONGODB_URI: "mongodb://127.0.0.1:27017/SkillBridge2"
      })
    ).not.toThrow();

    const invalidKey = "known-private-test-value";
    let errorMessage = "";
    try {
      loadConfig({
        NODE_ENV: "production",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        PLATFORM_ADMIN_MFA_ENCRYPTION_KEY: invalidKey,
        MONGODB_URI: "mongodb://127.0.0.1:27017/SkillBridge2"
      });
    } catch (error: unknown) {
      errorMessage = error instanceof Error ? error.message : "";
    }
    expect(errorMessage).toContain("PLATFORM_ADMIN_MFA_ENCRYPTION_KEY");
    expect(errorMessage).not.toContain(invalidKey);
  });

  it("uses the existing MongoDB URI and pins the SkillBridge2 database for local auth", () => {
    const config = loadConfig({
      NODE_ENV: "development",
      LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: "true",
      MONGODB_URI: "mongodb+srv://cluster.example/SkillBridge2",
      CORS_ORIGIN: "http://localhost:5173",
      AUTHENTICATION_ENABLED: "true",
      JWT_SIGNING_SECRET: testSigningSecret
    });

    expect(config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS).toBe(true);
    expect(getDatabaseConnectionConfig(config)).toEqual({
      uri: "mongodb+srv://cluster.example/SkillBridge2",
      databaseName: "SkillBridge2"
    });
  });

  it.each([
    {
      label: "missing existing MongoDB URI",
      overrides: { MONGODB_URI: undefined }
    },
    {
      label: "wrong database name",
      overrides: {
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2"
      }
    },
    {
      label: "authentication disabled",
      overrides: { AUTHENTICATION_ENABLED: "false" }
    },
    {
      label: "non-local CORS origin",
      overrides: { CORS_ORIGIN: "https://learn.example.org" }
    },
    {
      label: "multiple CORS origins",
      overrides: {
        CORS_ORIGIN: "http://localhost:5173,http://127.0.0.1:5173"
      }
    },
    {
      label: "production environment",
      overrides: { NODE_ENV: "production" }
    },
    {
      label: "test environment",
      overrides: { NODE_ENV: "test" }
    },
    {
      label: "demo mode",
      overrides: { DEMO_MODE: "true", NODE_ENV: "demo" }
    }
  ])("rejects local authentication with $label", ({ overrides }) => {
    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: "true",
        MONGODB_URI: "mongodb://127.0.0.1:27017/SkillBridge2",
        CORS_ORIGIN: "http://localhost:5173",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        ...overrides
      })
    ).toThrow(ConfigurationError);
  });

  it("rejects a URI targeting a different database when local authentication is enabled", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: "true",
        MONGODB_URI: "mongodb://existing-db.example/skillbridge2",
        CORS_ORIGIN: "http://localhost:5173",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret
      })
    ).toThrow(/MONGODB_URI/);
  });

  it("rejects local email-verification bypass in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS: "true",
        MONGODB_URI: "mongodb+srv://cluster.example/SkillBridge2",
        CORS_ORIGIN: "https://learn.example.org",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        PLATFORM_ADMIN_MFA_ENCRYPTION_KEY: testMfaEncryptionKey
      })
    ).toThrow(
      /LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS.*is allowed only when NODE_ENV=development/
    );
  });

  it.each([
    "mongodb://remote.example/SkillBridge2",
    "mongodb+srv://cluster.example/SkillBridge2",
    "mongodb://127.0.0.1:27017,remote.example:27017/SkillBridge2"
  ])("rejects non-loopback local provisioning URI %s without exposing it", (uri) => {
    expect(() => assertMongoUriTargetsLocalSkillBridgeDatabase(uri)).toThrow(
      /loopback MongoDB host/
    );
  });

  it("accepts loopback IPv4 and IPv6 provisioning targets", () => {
    expect(() =>
      assertMongoUriTargetsLocalSkillBridgeDatabase(
        "mongodb://127.0.0.1:27017/SkillBridge2"
      )
    ).not.toThrow();
    expect(() =>
      assertMongoUriTargetsLocalSkillBridgeDatabase(
        "mongodb://[::1]:27017/SkillBridge2"
      )
    ).not.toThrow();
  });

  it("rejects provisioning targets other than the existing SkillBridge2 database without exposing the URI", () => {
    const uri = "mongodb://user:secret@example.org/skillbridge2";
    let errorMessage = "";

    try {
      assertMongoUriTargetsSkillBridgeDatabase(uri);
    } catch (error: unknown) {
      errorMessage = error instanceof Error ? error.message : "";
    }

    expect(errorMessage).toBe(
      "MONGODB_URI must target the existing SkillBridge2 database."
    );
    expect(errorMessage).not.toContain("secret");
    expect(() => assertSkillBridgeDatabaseName("skillbridge2"))
      .toThrow("This operation is permitted only on the existing SkillBridge2 database.");
    expect(() => assertSkillBridgeDatabaseName("SkillBridge2")).not.toThrow();
  });

  it("uses only the explicitly configured isolated demo database", () => {
    const config = loadConfig({
      NODE_ENV: "demo",
      DEMO_MODE: "true",
      DEMO_MONGODB_URI: "mongodb://demo-host:27017/skillbridge2_demo",
      DEMO_JWT_SIGNING_SECRET: testSigningSecret,
      DEMO_DATABASE_NAME: "skillbridge2_demo",
      DEMO_WEB_APP_ORIGIN: "https://demo.skillbridge.example",
      CORS_ORIGIN: "https://demo.skillbridge.example",
      AUTHENTICATION_ENABLED: "true"
    });

    expect(config.DEMO_MODE).toBe(true);
    expect(getDatabaseConnectionConfig(config)).toEqual({
      uri: "mongodb://demo-host:27017/skillbridge2_demo",
      databaseName: "skillbridge2_demo"
    });
  });

  it.each([
    {
      NODE_ENV: "demo",
      DEMO_MODE: "true",
      MONGODB_URI: "mongodb://localhost:27017/skillbridge2",
      DEMO_MONGODB_URI: "mongodb://localhost:27017/skillbridge2_demo",
      DEMO_JWT_SIGNING_SECRET: testSigningSecret,
      DEMO_DATABASE_NAME: "skillbridge2_demo",
      DEMO_WEB_APP_ORIGIN: "http://localhost:5173",
      AUTHENTICATION_ENABLED: "true",
      JWT_SIGNING_SECRET: testSigningSecret
    },
    {
      NODE_ENV: "production",
      DEMO_MODE: "true",
      DEMO_MONGODB_URI: "mongodb://localhost:27017/skillbridge2_demo",
      DEMO_JWT_SIGNING_SECRET: testSigningSecret,
      DEMO_DATABASE_NAME: "skillbridge2_demo",
      DEMO_WEB_APP_ORIGIN: "https://demo.skillbridge.example",
      AUTHENTICATION_ENABLED: "true",
      JWT_SIGNING_SECRET: testSigningSecret
    },
    {
      NODE_ENV: "demo",
      DEMO_MODE: "true",
      DEMO_MONGODB_URI: "mongodb://localhost:27017/skillbridge2",
      DEMO_JWT_SIGNING_SECRET: testSigningSecret,
      DEMO_DATABASE_NAME: "skillbridge2_demo",
      DEMO_WEB_APP_ORIGIN: "http://localhost:5173",
      AUTHENTICATION_ENABLED: "true",
      JWT_SIGNING_SECRET: testSigningSecret
    }
  ])("rejects unsafe demo database or runtime settings", (overrides) => {
    expect(() =>
      loadConfig({
        ...overrides,
        CORS_ORIGIN: "http://localhost:5173"
      })
    ).toThrow(ConfigurationError);
  });

  it("rejects real email-provider configuration in demo mode", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "demo",
        DEMO_MODE: "true",
        DEMO_MONGODB_URI: "mongodb://localhost:27017/skillbridge2_demo",
        DEMO_JWT_SIGNING_SECRET: testSigningSecret,
        DEMO_DATABASE_NAME: "skillbridge2_demo",
        DEMO_WEB_APP_ORIGIN: "http://localhost:5173",
        CORS_ORIGIN: "http://localhost:5173",
        AUTHENTICATION_ENABLED: "true",
        RESEND_API_KEY: "test-key",
        RESEND_FROM: "verify@example.org",
        WEB_APP_ORIGIN: "https://learn.example.org"
      })
    ).toThrow(/real email settings must not be configured in demo mode/);
  });

  it("requires authentication to be explicitly enabled in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2"
      })
    ).toThrow(/AUTHENTICATION_ENABLED.*must be true in production/);
  });

  it("accepts complete Resend configuration and rejects partial configuration", () => {
    const config = loadConfig({
      MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
      RESEND_API_KEY: "test-key",
      RESEND_FROM: "SkillBridge <verify@example.org>",
      WEB_APP_ORIGIN: "https://learn.example.org"
    });

    expect(config.RESEND_API_KEY).toBe("test-key");
    expect(config.RESEND_FROM).toBe("SkillBridge <verify@example.org>");
    expect(config.WEB_APP_ORIGIN).toBe("https://learn.example.org");
    expect(() =>
      loadConfig({
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
        RESEND_API_KEY: "test-key"
      })
    ).toThrow(/RESEND_API_KEY, RESEND_FROM, and WEB_APP_ORIGIN/);
  });

  it("requires a safe HTTP origin for verification links", () => {
    expect(() =>
      loadConfig({
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
        RESEND_API_KEY: "test-key",
        RESEND_FROM: "verify@example.org",
        WEB_APP_ORIGIN: "https://learn.example.org/path"
      })
    ).toThrow(/WEB_APP_ORIGIN/);
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
        RESEND_API_KEY: "test-key",
        RESEND_FROM: "verify@example.org",
        WEB_APP_ORIGIN: "http://learn.example.org"
      })
    ).toThrow(/WEB_APP_ORIGIN.*production and demo hosts must use HTTPS/);
  });

  it.each([undefined, "", "c2hvcnQ"])(
    "rejects a missing or weak JWT signing secret when authentication is enabled",
    (JWT_SIGNING_SECRET) => {
      expect(() =>
        loadConfig({
          MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
          AUTHENTICATION_ENABLED: "true",
          JWT_SIGNING_SECRET
        })
      ).toThrow(ConfigurationError);
    }
  );

  it.each([
    { JWT_ISSUER: "not-an-issuer" },
    { JWT_ACCESS_TOKEN_TTL_SECONDS: "0" },
    { JWT_ACCESS_TOKEN_TTL_SECONDS: "601" },
    { JWT_ACCESS_TOKEN_TTL_SECONDS: "not-a-number" }
  ])("rejects invalid JWT issuer or lifetime configuration", (overrides) => {
    expect(() =>
      loadConfig({
        MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2",
        AUTHENTICATION_ENABLED: "true",
        JWT_SIGNING_SECRET: testSigningSecret,
        ...overrides
      })
    ).toThrow(ConfigurationError);
  });

  it("rejects a missing MongoDB URI with a clear configuration error", () => {
    expect(() => loadConfig({})).toThrow(ConfigurationError);
    expect(() => loadConfig({})).toThrow(/MONGODB_URI/);
    expect(() => loadConfig({})).toThrow(/apps\/api\/\.env/);
  });

  it("rejects invalid ports and non-origin CORS URLs", () => {
    expect(() =>
      loadConfig({
        PORT: "70000",
        MONGODB_URI: "mongodb://localhost:27017/skillbridge2",
        CORS_ORIGIN: "http://localhost:5173/dashboard"
      })
    ).toThrow(/PORT|CORS_ORIGIN/);
  });
});

describe("getDemoAccountDatabaseConfig", () => {
  const demoEnvironment: NodeJS.ProcessEnv = {
    NODE_ENV: "development",
    DEMO_MODE: "false",
    MONGODB_URI: "mongodb://primary-host:27017/skillbridge2",
    DEMO_MONGODB_URI: "mongodb://demo-host:27017/skillbridge2_demo",
    DEMO_DATABASE_NAME: "skillbridge2_demo",
    AUTHENTICATION_ENABLED: "true",
    DEMO_JWT_SIGNING_SECRET: testSigningSecret
  };

  it("uses only the dedicated demo URI without requiring demo mode flags", () => {
    expect(getDemoAccountDatabaseConfig(demoEnvironment)).toEqual({
      uri: "mongodb://demo-host:27017/skillbridge2_demo",
      databaseName: "skillbridge2_demo"
    });
  });

  it("refuses production and incorrect demo database targets", () => {
    expect(() =>
      getDemoAccountDatabaseConfig({
        ...demoEnvironment,
        NODE_ENV: "production"
      })
    ).toThrow(DemoAccountConfigurationError);
    expect(() =>
      getDemoAccountDatabaseConfig({
        ...demoEnvironment,
        DEMO_MONGODB_URI: "mongodb://demo-host:27017/skillbridge2"
      })
    ).toThrow(/DEMO_MONGODB_URI must target skillbridge2_demo/);
    expect(() =>
      getDemoAccountDatabaseConfig({
        ...demoEnvironment,
        DEMO_DATABASE_NAME: "skillbridge2"
      })
    ).toThrow(/DEMO_DATABASE_NAME=skillbridge2_demo/);
  });

  it("requires authentication and a strong demo signing secret", () => {
    expect(() =>
      getDemoAccountDatabaseConfig({
        ...demoEnvironment,
        AUTHENTICATION_ENABLED: "false"
      })
    ).toThrow(/AUTHENTICATION_ENABLED=true/);
    expect(() =>
      getDemoAccountDatabaseConfig({
        ...demoEnvironment,
        DEMO_JWT_SIGNING_SECRET: "weak"
      })
    ).toThrow(/DEMO_JWT_SIGNING_SECRET/);
  });
});
