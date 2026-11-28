import "dotenv/config";
import mongoose from "mongoose";
import { hostname, userInfo } from "node:os";
import { pathToFileURL } from "node:url";
import {
  assertMongoUriTargetsSkillBridgeDatabase,
  ConfigurationError,
  loadConfig,
  SKILLBRIDGE_DATABASE_NAME
} from "../src/config/env.js";
import {
  parseProvisioningArguments,
  ProvisioningArgumentError
} from "../src/config/platform-admin-provisioning.js";
import { HttpError } from "../src/middleware/errors.js";
import { verifyMongoTransactionSupport } from "../src/database/connection.js";
import { provisionPlatformAdministrator } from "../src/modules/identity/services/platform-admin-provisioning.service.js";

class MissingDatabaseUriError extends Error {}

async function run(): Promise<void> {
  try {
    const input = parseProvisioningArguments(process.argv.slice(2));
    const config = loadConfig();
    if (config.DEMO_MODE || !config.MONGODB_URI) {
      throw new MissingDatabaseUriError(
        "Provisioning requires the configured existing SkillBridge2 database."
      );
    }

    assertMongoUriTargetsSkillBridgeDatabase(config.MONGODB_URI);
    await mongoose.connect(config.MONGODB_URI, {
      dbName: SKILLBRIDGE_DATABASE_NAME,
      serverSelectionTimeoutMS: 5000
    });
    if (mongoose.connection.name !== SKILLBRIDGE_DATABASE_NAME) {
      throw new ConfigurationError(
        "Provisioning is permitted only against the existing SkillBridge2 database."
      );
    }
    if (!(await verifyMongoTransactionSupport())) {
      throw new HttpError(
        503,
        "SERVICE_UNAVAILABLE",
        "Provisioning requires verified MongoDB transaction support."
      );
    }
    const operator = `${userInfo().username}@${hostname()}`;
    await provisionPlatformAdministrator(
      input.email,
      operator,
      input.reason,
      input.approvalReference,
      new Date(),
      config.LOCAL_DEVELOPMENT_EMAIL_VERIFICATION_BYPASS
    );
    console.log("Platform administrator provisioned and audit event recorded.");
  } catch (error: unknown) {
    if (
      error instanceof ProvisioningArgumentError ||
      error instanceof MissingDatabaseUriError ||
      error instanceof ConfigurationError ||
      error instanceof HttpError
    ) {
      console.error(error.message);
    } else {
      console.error(
        "Platform administrator provisioning failed; database details were redacted."
      );
    }
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      try {
        await mongoose.disconnect();
      } catch {
        console.error("Database cleanup failed after provisioning attempt.");
        process.exitCode = 1;
      }
    }
  }
}

if (process.argv[1]) {
  const entryPointUrl = pathToFileURL(process.argv[1]).href;
  if (entryPointUrl === import.meta.url) {
    void run();
  }
}
