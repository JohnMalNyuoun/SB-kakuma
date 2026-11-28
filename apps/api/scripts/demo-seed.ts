import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import {
  DemoSeedConfigurationError,
  parseDemoSeedArguments,
  readDemoSeedPasswords
} from "../src/config/demo-seed.js";
import { getDatabaseConnectionConfig, loadConfig } from "../src/config/env.js";
import { connectToDatabase, disconnectFromDatabase } from "../src/database/connection.js";
import { demoSeedStore } from "../src/modules/identity/repositories/demo-seed.repository.js";
import { hashPassword } from "../src/modules/identity/services/password-hasher.js";
import { seedDemoEnvironment } from "../src/modules/identity/services/demo-seed.service.js";

async function run(): Promise<void> {
  let exitCode = 0;
  try {
    parseDemoSeedArguments(process.argv.slice(2));
    const config = loadConfig();
    if (!config.DEMO_MODE || config.NODE_ENV !== "demo") {
      throw new DemoSeedConfigurationError(
        "Seeding is allowed only with DEMO_MODE=true and NODE_ENV=demo."
      );
    }

    const database = getDatabaseConnectionConfig(config);
    const passwords = readDemoSeedPasswords();
    await connectToDatabase(database.uri, database.databaseName);
    const result = await seedDemoEnvironment(
      passwords,
      demoSeedStore,
      hashPassword
    );
    console.log(
      `Demo seed complete: ${result.accountsCreated} accounts, ` +
      `${result.institutionCreated ? 1 : 0} institution, ` +
      `${result.membershipsCreated} memberships created.`
    );
  } catch (error: unknown) {
    if (error instanceof DemoSeedConfigurationError) {
      console.error(error.message);
    } else {
      console.error(
        "Demo seeding failed; database details and credential values were not logged."
      );
    }
    exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      try {
        await disconnectFromDatabase();
      } catch {
        console.error("Database cleanup failed after demo seeding.");
        exitCode = 1;
      }
    }
  }
  process.exitCode = exitCode;
}

if (process.argv[1]) {
  const entryPointUrl = pathToFileURL(process.argv[1]).href;
  if (entryPointUrl === import.meta.url) {
    void run();
  }
}
