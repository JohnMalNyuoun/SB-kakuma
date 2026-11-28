import { beforeEach, describe, expect, it, vi } from "vitest";

const databaseMocks = vi.hoisted(() => ({
  readyState: 0,
  host: "localhost",
  name: "skillbridge-test",
  replicaSetName: "skillbridge-test-rs",
  helloResponse: { setName: "skillbridge-test-rs" } as Record<string, unknown>,
  readPreferenceMode: "primary",
  connect: vi.fn(),
  disconnect: vi.fn(),
  adminCommand: vi.fn(),
  ensureIndexes: vi.fn(),
  collectionDocuments: [] as Record<string, unknown>[],
  collection: vi.fn()
}));

vi.mock("mongoose", () => ({
  default: {
    connection: {
      get readyState() {
        return databaseMocks.readyState;
      },
      get host() {
        return databaseMocks.host;
      },
      get name() {
        return databaseMocks.name;
      },
      collection: databaseMocks.collection,
      get db() {
        return {
          admin: () => ({ command: databaseMocks.adminCommand })
        };
      },
      getClient() {
        return {
          options: {
            replicaSet: databaseMocks.replicaSetName
          },
          readPreference: {
            mode: databaseMocks.readPreferenceMode
          }
        };
      }
    },
    connect: databaseMocks.connect,
    disconnect: databaseMocks.disconnect,
    collection: databaseMocks.collection
  }
}));

vi.mock("../../src/database/ensureIndexes.js", () => ({
  ensureDatabaseIndexes: databaseMocks.ensureIndexes
}));

import {
  connectToDatabase,
  getDatabaseDiagnostics,
  isDatabaseConnected,
  isMongoTransactionSupportReady,
  isAuthenticationMigrationReady,
  verifyMongoTransactionSupport,
  verifyAuthenticationMigrationReadiness
} from "../../src/database/connection.js";

describe("database readiness and index creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    databaseMocks.readyState = 0;
    databaseMocks.connect.mockImplementation(async () => {
      databaseMocks.readyState = 1;
    });
    databaseMocks.ensureIndexes.mockResolvedValue(undefined);
    databaseMocks.collectionDocuments = [];
    databaseMocks.helloResponse = { setName: "skillbridge-test-rs" };
    databaseMocks.adminCommand.mockImplementation(async () => databaseMocks.helloResponse);
    databaseMocks.collection.mockImplementation(() => ({
      find: () => ({
        async *[Symbol.asyncIterator]() {
          for (const document of databaseMocks.collectionDocuments) {
            yield document;
          }
        }
      }),
      updateMany: vi.fn()
    }));
  });

  it("reports readiness only after index creation completes", async () => {
    let finishIndexCreation: (() => void) | undefined;
    const indexCreation = new Promise<void>((resolve) => {
      finishIndexCreation = resolve;
    });
    databaseMocks.ensureIndexes.mockReturnValueOnce(indexCreation);

    const connectionTask = connectToDatabase("mongodb://localhost/test");
    await vi.waitFor(() => {
      expect(databaseMocks.ensureIndexes).toHaveBeenCalledOnce();
    });

    expect(isDatabaseConnected()).toBe(false);
    expect(finishIndexCreation).toBeDefined();
    finishIndexCreation?.();
    await connectionTask;

    expect(isDatabaseConnected()).toBe(true);
  });

  it("keeps readiness false when index creation fails", async () => {
    databaseMocks.ensureIndexes.mockRejectedValueOnce(
      new Error("Index creation failed.")
    );

    await expect(
      connectToDatabase("mongodb://localhost/test")
    ).rejects.toThrow("Index creation failed.");

    expect(databaseMocks.connect).toHaveBeenCalledOnce();
    expect(isDatabaseConnected()).toBe(false);
  });

  it("reports only host, database name, and state from the active Mongoose connection", () => {
    databaseMocks.readyState = 1;
    databaseMocks.host = "mongo.example.test";
    databaseMocks.name = "SkillBridge2";

    expect(getDatabaseDiagnostics()).toEqual({
      hostOrCluster: "mongo.example.test",
      databaseName: "SkillBridge2",
      connectionState: "connected",
      replicaSetName: "skillbridge-test-rs",
      readPreferenceMode: "primary"
    });
  });

  it("verifies replica-set transaction support from MongoDB server capabilities", async () => {
    databaseMocks.readyState = 1;

    await expect(verifyMongoTransactionSupport()).resolves.toBe(true);

    expect(databaseMocks.adminCommand).toHaveBeenCalledWith({ hello: 1 });
    expect(isMongoTransactionSupportReady()).toBe(true);
  });

  it("fails closed when the connected MongoDB server is standalone", async () => {
    databaseMocks.readyState = 1;
    databaseMocks.helloResponse = {};

    await expect(verifyMongoTransactionSupport()).resolves.toBe(false);

    expect(isMongoTransactionSupportReady()).toBe(false);
  });

  it("recognizes mongos deployments as transaction capable", async () => {
    databaseMocks.readyState = 1;
    databaseMocks.helloResponse = { msg: "isdbgrid" };

    await expect(verifyMongoTransactionSupport()).resolves.toBe(true);
  });

  it("keeps authentication migration readiness separate from database readiness", async () => {
    databaseMocks.readyState = 1;
    databaseMocks.collectionDocuments = [
      { authVersion: 0 },
      { authVersion: 4 }
    ];

    const verification = await verifyAuthenticationMigrationReadiness();

    expect(verification.ready).toBe(true);
    expect(isAuthenticationMigrationReady()).toBe(true);
    expect(isDatabaseConnected()).toBe(false);
  });

  it("fails authentication migration readiness for missing or invalid versions", async () => {
    databaseMocks.readyState = 1;
    databaseMocks.collectionDocuments = [
      { authVersion: 0 },
      {}
    ];

    const verification = await verifyAuthenticationMigrationReadiness();

    expect(verification.ready).toBe(false);
    expect(isAuthenticationMigrationReady()).toBe(false);
  });
});
