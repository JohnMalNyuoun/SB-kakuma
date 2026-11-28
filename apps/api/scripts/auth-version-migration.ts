import "dotenv/config";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import {
  executeAuthVersionBackfill,
  verifyAuthenticationMigration,
  type AuthVersionCollection
} from "../src/database/auth-version-migration.js";

export type MigrationMode = "dry-run" | "execute" | "verify";
export type MigrationPhase =
  | "arguments"
  | "connect"
  | "dry-run"
  | "execute"
  | "post-execution-verify"
  | "verify";

export class PostExecutionVerificationError extends Error {
  constructor() {
    super(
      "Post-execution verification failed; account changes may have occurred."
    );
    this.name = "PostExecutionVerificationError";
  }
}

export function parseMode(argumentsList: string[]): MigrationMode {
  const allowed = new Set(["--dry-run", "--execute", "--verify"]);
  const unknown = argumentsList.filter((argument) => !allowed.has(argument));

  if (unknown.length > 0) {
    throw new Error(`Unknown migration argument: ${unknown[0]}`);
  }

  const hasDryRun = argumentsList.includes("--dry-run");
  const hasExecute = argumentsList.includes("--execute");
  const hasVerify = argumentsList.includes("--verify");
  const hasDuplicates =
    argumentsList.filter((argument) => argument === "--dry-run").length > 1 ||
    argumentsList.filter((argument) => argument === "--execute").length > 1 ||
    argumentsList.filter((argument) => argument === "--verify").length > 1;

  if (hasDuplicates) {
    throw new Error("Each migration mode may be specified only once.");
  }
  const modeCount =
    (hasDryRun ? 1 : 0) + (hasExecute ? 1 : 0) + (hasVerify ? 1 : 0);

  if (modeCount === 0) {
    return "dry-run";
  }

  if (modeCount !== 1) {
    throw new Error(
      "Choose exactly one mode: --dry-run, --execute, or --verify."
    );
  }

  if (hasExecute) {
    return "execute";
  }

  if (hasVerify) {
    return "verify";
  }

  return "dry-run";
}

export function getMigrationExitCode(
  failure: boolean
): number {
  return failure ? 2 : 0;
}

export async function runMigrationCommand(
  mode: MigrationMode,
  collection: AuthVersionCollection
): Promise<{ success: boolean; output: Record<string, unknown> }> {
  if (mode === "execute") {
    const execution = await executeAuthVersionBackfill(collection);
    let verification: Awaited<
      ReturnType<typeof verifyAuthenticationMigration>
    >;
    try {
      verification = await verifyAuthenticationMigration(collection);
    } catch {
      throw new PostExecutionVerificationError();
    }

    if (!verification.ready) {
      return {
        success: false,
        output: {
          mode,
          before: execution.counts,
          modifiedCount: execution.modifiedCount,
          after: verification.counts,
          success: false
        }
      };
    }

    return {
      success: true,
      output: {
        mode,
        before: execution.counts,
        modifiedCount: execution.modifiedCount,
        after: verification.counts,
        success: true
      }
    };
  }

  const verification = await verifyAuthenticationMigration(collection);
  return {
    success: verification.ready,
    output: {
      mode,
      counts: verification.counts,
      success: verification.ready
    }
  };
}

async function run(): Promise<void> {
  let phase: MigrationPhase = "arguments";

  try {
    const mode = parseMode(process.argv.slice(2));
    const uri = process.env.MONGODB_URI;

    if (!uri) {
      phase = "connect";
      throw new Error("MONGODB_URI is required for migration tooling.");
    }

    phase = "connect";
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000
    });

    const collection = mongoose.connection.collection(
      "accounts"
    ) as unknown as AuthVersionCollection;

    phase =
      mode === "execute"
        ? "execute"
        : mode === "verify"
          ? "verify"
          : "dry-run";
    const result = await runMigrationCommand(mode, collection);
    console.log(JSON.stringify(result.output));

    if (!result.success) {
      if (mode === "execute") {
        phase = "post-execution-verify";
      }
      process.exitCode = getMigrationExitCode(true);
      return;
    }

    process.exitCode = getMigrationExitCode(false);
  } catch (error: unknown) {
    const message =
      error instanceof PostExecutionVerificationError
        ? "Post-execution verification failed; account changes may have occurred."
        : error instanceof Error &&
      error.message.startsWith(
        "Authentication migration stopped:"
      )
        ? "Migration stopped before execution due to malformed or negative authVersion values."
        : phase === "execute"
          ? "Migration stopped during execution; account changes may have occurred."
        : phase === "post-execution-verify"
          ? "Post-execution verification failed; account changes may have occurred."
          : "Migration stopped before execution; no migration writes were requested.";
    void error;
    console.error(message);
    process.exitCode = phase === "arguments" ? 2 : 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      try {
        await mongoose.disconnect();
      } catch (error: unknown) {
        void error;
        console.error("Database cleanup failed after migration attempt.");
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
