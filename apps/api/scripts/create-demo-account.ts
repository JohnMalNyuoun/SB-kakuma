import "dotenv/config";
import mongoose from "mongoose";
import { hostname, userInfo } from "node:os";
import { pathToFileURL } from "node:url";
import { ACCOUNT_ROLES, type AccountRole } from "@skillbridge/shared";
import {
  DEMO_ACCOUNT_DATABASE_NAME,
  DemoAccountConfigurationError,
  getDemoAccountDatabaseConfig
} from "../src/config/demo-account.js";
import {
  connectToDatabase,
  disconnectFromDatabase,
  verifyAuthenticationMigrationReadiness
} from "../src/database/connection.js";
import { hashPassword } from "../src/modules/identity/services/password-hasher.js";
import {
  DemoAccountProvisioningError,
  provisionDemoAccount
} from "../src/modules/identity/services/demo-account-provisioning.service.js";

class DemoAccountCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoAccountCliError";
  }
}

export function parseDemoAccountArguments(argumentsList: string[]): void {
  if (argumentsList.length !== 1 || argumentsList[0] !== "--confirm") {
    throw new DemoAccountCliError(
      "Account creation requires the explicit --confirm option."
    );
  }
}

function promptLine(label: string, secret = false): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) {
    return Promise.reject(
      new DemoAccountCliError(
        "Run this command in an interactive terminal so account credentials are not passed as command-line arguments."
      )
    );
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const wasRaw = input.isRaw;
    process.stdout.write(label);
    input.setRawMode(true);
    input.setEncoding("utf8");

    const cleanup = (): void => {
      input.off("data", onData);
      input.setRawMode(wasRaw);
      process.stdout.write("\n");
    };

    const onData = (chunk: Buffer | string): void => {
      for (const character of String(chunk)) {
        if (character === "\u0003") {
          cleanup();
          reject(new DemoAccountCliError("Account creation cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          const characters = Array.from(value);
          if (characters.length > 0) {
            characters.pop();
            value = characters.join("");
            process.stdout.write("\b \b");
          }
          continue;
        }
        if (character.charCodeAt(0) >= 32) {
          value += character;
          process.stdout.write(secret ? "*" : character);
        }
      }
    };

    input.on("data", onData);
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

async function promptRole(): Promise<AccountRole> {
  console.log(`Available account roles: ${ACCOUNT_ROLES.join(", ")}`);
  const role = (await promptLine("Role: ")).trim();
  const selectedRole = ACCOUNT_ROLES.find((candidate) => candidate === role);
  if (!selectedRole) {
    throw new DemoAccountCliError("Choose one of the listed account roles.");
  }
  return selectedRole;
}

async function promptPassword(): Promise<string> {
  const password = await promptLine("Password (hidden): ", true);
  const confirmation = await promptLine("Confirm password (hidden): ", true);
  if (
    password.length < 12 ||
    password.length > 128 ||
    password !== confirmation
  ) {
    throw new DemoAccountCliError(
      "Passwords must match and contain 12-128 characters."
    );
  }
  return password;
}

async function run(): Promise<void> {
  let exitCode = 0;
  try {
    parseDemoAccountArguments(process.argv.slice(2));
    const database = getDemoAccountDatabaseConfig();

    const role = await promptRole();
    const displayName = (await promptLine("Full name: ")).trim();
    const email = (await promptLine("Email: ")).trim();
    let platformAdminReason: string | undefined;
    if (role === "platform_admin") {
      platformAdminReason = (
        await promptLine("Platform administrator audit reason: ")
      ).trim();
    }
    const password = await promptPassword();

    console.log(
      `\nTarget database: ${DEMO_ACCOUNT_DATABASE_NAME} (isolated demo database)`
    );
    console.log(`Account: ${email}`);
    console.log(`Role: ${role}`);
    if (role === "institution_admin") {
      console.log(
        "Institution: SkillBridge Demo Institute (active, scoped membership)"
      );
    }
    if ((await promptLine('Type "CREATE" to continue: ')).trim() !== "CREATE") {
      throw new DemoAccountCliError("Account creation cancelled.");
    }

    await connectToDatabase(database.uri, database.databaseName);
    if (mongoose.connection.name !== DEMO_ACCOUNT_DATABASE_NAME) {
      throw new DemoAccountConfigurationError(
        `Connected database is not ${DEMO_ACCOUNT_DATABASE_NAME}; refusing to create the account.`
      );
    }

    const migrationReadiness = await verifyAuthenticationMigrationReadiness();
    if (!migrationReadiness.ready) {
      throw new DemoAccountConfigurationError(
        "Authentication data is not ready; resolve the authVersion migration before creating accounts."
      );
    }

    const passwordHash = await hashPassword(password);
    const account = await provisionDemoAccount({
      email,
      displayName,
      passwordHash,
      role,
      operator: `${userInfo().username}@${hostname()}`,
      ...(platformAdminReason ? { platformAdminReason } : {})
    });
    console.log(
      `Created active, locally verified ${account.role} account ${account.email}.`
    );
  } catch (error: unknown) {
    if (
      error instanceof DemoAccountCliError ||
      error instanceof DemoAccountProvisioningError ||
      error instanceof DemoAccountConfigurationError
    ) {
      console.error(error.message);
    } else if (isDuplicateKeyError(error)) {
      console.error(
        "A unique demo account or institution membership already exists; no account was created."
      );
    } else {
      console.error(
        "Local account creation failed. Check demo database connectivity, transaction support, and authentication readiness; database details and credential values were withheld."
      );
    }
    exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      try {
        await disconnectFromDatabase();
      } catch {
        console.error("Database cleanup failed after account creation attempt.");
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
