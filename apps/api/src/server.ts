import "dotenv/config";
import { createApp } from "./app.js";
import {
  ConfigurationError,
  getDatabaseConnectionConfig,
  loadConfig
} from "./config/env.js";
import { createJwtSigningConfiguration } from "./config/jwt.js";
import { createLogger } from "./logging/logger.js";
import { createAccessTokenService } from "./modules/identity/services/access-token.service.js";
import { createAccessTokenVerifier } from "./modules/identity/services/access-token-verification.service.js";
import { createPlatformAdminMfaService } from "./modules/identity/services/platform-admin-mfa.service.js";
import {
  connectToDatabase,
  disconnectFromDatabase,
  getDatabaseDiagnostics,
  isDatabaseConnected,
  isAuthenticationMigrationReady,
  isMongoTransactionSupportReady,
  registerDatabaseEvents,
  verifyMongoTransactionSupport,
  verifyAuthenticationMigrationReadiness
} from "./database/connection.js";

import type { Server } from "node:http";

export interface AuthenticationStartupOptions {
  authenticationEnabled: boolean;
  verifyAuthentication: () => Promise<{ ready: boolean }>;
  listen: () => Server;
}

export class AuthenticationMigrationVerificationError extends Error {
  constructor() {
    super(
      "Authentication migration verification failed; refusing startup."
    );
    this.name = "AuthenticationMigrationVerificationError";
  }
}

export function getApiListenHost(
  localDevelopmentEmailVerificationBypass: boolean
): "127.0.0.1" | undefined {
  return localDevelopmentEmailVerificationBypass ? "127.0.0.1" : undefined;
}

export async function startListeningAfterAuthenticationVerification(
  options: AuthenticationStartupOptions
): Promise<Server> {
  if (!options.authenticationEnabled) {
    return options.listen();
  }

  const verification = await options.verifyAuthentication();

  if (!verification.ready) {
    throw new AuthenticationMigrationVerificationError();
  }

  return options.listen();
}

export function registerListenerErrorCleanup(
  server: Server,
  onError: (error: Error) => void
): void {
  server.once("error", onError);
}

export async function startServer(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.NODE_ENV);
  const jwtConfiguration = config.AUTHENTICATION_ENABLED
    ? createJwtSigningConfiguration({
        ...config,
        JWT_SIGNING_SECRET: config.DEMO_MODE
          ? config.DEMO_JWT_SIGNING_SECRET
          : config.JWT_SIGNING_SECRET
      })
    : undefined;
  const accessTokenService = jwtConfiguration
    ? createAccessTokenService(jwtConfiguration)
    : undefined;
  const verifyAccessToken = jwtConfiguration
    ? createAccessTokenVerifier(jwtConfiguration)
    : undefined;
  const platformAdminMfaService =
    jwtConfiguration &&
    config.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY &&
    accessTokenService
      ? createPlatformAdminMfaService(
          jwtConfiguration,
          Buffer.from(
            config.PLATFORM_ADMIN_MFA_ENCRYPTION_KEY,
            "base64url"
          ),
          accessTokenService,
          {
            allowUnverifiedLocalDevelopment:
              config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS
          }
        )
      : undefined;
  const databaseConfig = getDatabaseConnectionConfig(config);
  const app = createApp({
    config,
    isDatabaseConnected,
    isAuthenticationMigrationReady,
    isTransactionSupportReady: isMongoTransactionSupportReady,
    ...(accessTokenService ? { accessTokenService } : {}),
    ...(platformAdminMfaService ? { platformAdminMfaService } : {}),
    ...(verifyAccessToken ? { verifyAccessToken } : {}),
    logger
  });
  let server: Server | undefined;

  function listen(): Server {
    const onListening = () => {
      logger.info({ port: config.PORT }, "SkillBridge API is listening.");
    };
    const host = getApiListenHost(
      config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS
    );
    return host
      ? app.listen(config.PORT, host, onListening)
      : app.listen(config.PORT, onListening);
  }

  if (!config.AUTHENTICATION_ENABLED) {
    server = listen();
  }

  registerDatabaseEvents(logger);

  let isShuttingDown = false;
  let databaseRetryTimer: NodeJS.Timeout | undefined;
  let databaseConnectionTask: Promise<void> = Promise.resolve();

  function attemptDatabaseConnection(): void {
    if (isShuttingDown) {
      return;
    }

    databaseConnectionTask = connectToDatabase(
      databaseConfig.uri,
      databaseConfig.databaseName
    )
      .then(async () => {
        let transactionsReady = false;
        try {
          transactionsReady = await verifyMongoTransactionSupport();
        } catch {
          logger.warn(
            "MongoDB transaction support could not be verified; administrative changes are disabled."
          );
        }
        if (!transactionsReady) {
          logger.warn(
            "MongoDB transaction support is unavailable; administrative changes are disabled."
          );
        }
        if (config.NODE_ENV === "development") {
          logger.info(
            { database: getDatabaseDiagnostics() },
            "Development-only MongoDB connection diagnostic."
          );
        }
        if (config.AUTHENTICATION_ENABLED) {
          let verification: Awaited<
            ReturnType<typeof verifyAuthenticationMigrationReadiness>
          >;
          try {
            verification = await verifyAuthenticationMigrationReadiness();
          } catch {
            throw new AuthenticationMigrationVerificationError();
          }
          if (!verification.ready) {
            throw new AuthenticationMigrationVerificationError();
          }
          logger.info(
            { accountCount: verification.counts.total },
            "Authentication migration verification succeeded."
          );
          server = await startListeningAfterAuthenticationVerification({
            authenticationEnabled: true,
            verifyAuthentication: async () => verification,
            listen
          });
          registerListenerErrorCleanup(server, (listenerError) => {
            isShuttingDown = true;
            logger.fatal(
              { err: listenerError },
              "HTTP listener failed to start."
            );
            process.exitCode = 1;
            void finishShutdown(listenerError);
          });
          return;
        }
        logger.info("MongoDB is ready.");
      })
      .catch((error: unknown) => {
        if (
          error instanceof AuthenticationMigrationVerificationError
        ) {
          logger.fatal(
            "Authentication migration verification failed; startup is closed."
          );
          isShuttingDown = true;
          if (databaseRetryTimer) {
            clearTimeout(databaseRetryTimer);
          }
          process.exitCode = 1;
          void disconnectFromDatabase()
            .catch((disconnectError: unknown) => {
              logger.error(
                { err: disconnectError },
                "MongoDB disconnection failed during startup shutdown."
              );
            });
          return;
        }
        logger.error(
          { err: error },
          "MongoDB connection failed; readiness remains unavailable."
        );
        if (!isShuttingDown) {
          databaseRetryTimer = setTimeout(attemptDatabaseConnection, 5000);
        }
      });
  }

  async function finishShutdown(serverError?: Error): Promise<void> {
    if (serverError) {
      logger.error({ err: serverError }, "HTTP server shutdown failed.");
      process.exitCode = 1;
    }

    await databaseConnectionTask;

    try {
      await disconnectFromDatabase();
      logger.info("MongoDB disconnected.");
    } catch (error: unknown) {
      logger.error({ err: error }, "MongoDB disconnection failed.");
      process.exitCode = 1;
    }
  }

  function shutdown(signal: NodeJS.Signals): void {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    logger.info({ signal }, "Graceful shutdown started.");
    if (databaseRetryTimer) {
      clearTimeout(databaseRetryTimer);
    }
    if (server) {
      server.close((error) => {
        void finishShutdown(error);
      });
    } else {
      void finishShutdown();
    }
  }

  if (!config.AUTHENTICATION_ENABLED && server) {
    registerListenerErrorCleanup(server, (listenerError) => {
      isShuttingDown = true;
      logger.fatal(
        { err: listenerError },
        "HTTP listener failed to start."
      );
      process.exitCode = 1;
      void finishShutdown(listenerError);
    });
  }

  attemptDatabaseConnection();
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const startupLogger = createLogger(process.env.NODE_ENV);

if (process.env.NODE_ENV !== "test") {
  startServer().catch((error: unknown) => {
    if (error instanceof ConfigurationError) {
      startupLogger.fatal(
        { configurationError: error.message },
        "SkillBridge API startup failed."
      );
    } else {
      startupLogger.fatal({ err: error }, "SkillBridge API startup failed.");
    }
    process.exitCode = 1;
  });
}
