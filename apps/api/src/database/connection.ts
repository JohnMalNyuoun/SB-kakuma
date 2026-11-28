import type { Logger } from "pino";
import mongoose from "mongoose";
import { ensureDatabaseIndexes } from "./ensureIndexes.js";
import {
  verifyAuthenticationMigration,
  type AuthVersionCollection
} from "./auth-version-migration.js";

let databaseReady = false;
let authenticationMigrationReady = false;
let transactionSupportReady = false;

export interface DatabaseDiagnostics {
  hostOrCluster: string | null;
  databaseName: string | null;
  connectionState: "disconnected" | "connected" | "connecting" | "disconnecting" | "unknown";
  replicaSetName: string | null;
  readPreferenceMode: string;
}

export function getDatabaseDiagnostics(): DatabaseDiagnostics {
  const { host, name, readyState } = mongoose.connection;
  const client = mongoose.connection.getClient();
  const connectionState =
    readyState === 0
      ? "disconnected"
      : readyState === 1
        ? "connected"
        : readyState === 2
          ? "connecting"
          : readyState === 3
            ? "disconnecting"
            : "unknown";

  return {
    hostOrCluster: host || null,
    databaseName: name || null,
    connectionState,
    replicaSetName: client.options.replicaSet || null,
    readPreferenceMode: client.readPreference.mode
  };
}

export async function connectToDatabase(
  uri: string,
  databaseName?: string
): Promise<void> {
  databaseReady = false;

  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      ...(databaseName ? { dbName: databaseName } : {})
    });
  }

  await ensureDatabaseIndexes();
  databaseReady = true;
}

export async function disconnectFromDatabase(): Promise<void> {
  databaseReady = false;
  authenticationMigrationReady = false;
  transactionSupportReady = false;

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1 && databaseReady;
}

export async function verifyMongoTransactionSupport(): Promise<boolean> {
  transactionSupportReady = false;
  const database = mongoose.connection.db;
  if (mongoose.connection.readyState !== 1 || !database) {
    return false;
  }

  const hello = await database.admin().command({ hello: 1 });
  transactionSupportReady =
    (typeof hello.setName === "string" && hello.setName.length > 0) ||
    hello.msg === "isdbgrid";
  return transactionSupportReady;
}

export function isMongoTransactionSupportReady(): boolean {
  return transactionSupportReady;
}

export async function verifyAuthenticationMigrationReadiness(): Promise<{
  ready: boolean;
  counts: {
    total: number;
    missing: number;
    null: number;
    malformed: number;
    negative: number;
    valid: number;
  };
}> {
  authenticationMigrationReady = false;
  const collection = mongoose.connection.collection(
    "accounts"
  ) as unknown as AuthVersionCollection;
  const verification = await verifyAuthenticationMigration(collection);
  authenticationMigrationReady = verification.ready;
  return verification;
}

export function isAuthenticationMigrationReady(): boolean {
  return authenticationMigrationReady;
}

export function registerDatabaseEvents(logger: Logger): void {
  mongoose.connection.on("connected", () => {
    logger.info("MongoDB connection established.");
  });

  mongoose.connection.on("disconnected", () => {
    transactionSupportReady = false;
    logger.warn("MongoDB connection disconnected.");
  });

  mongoose.connection.on("error", (error: Error) => {
    logger.error({ err: error }, "MongoDB connection error.");
  });
}
