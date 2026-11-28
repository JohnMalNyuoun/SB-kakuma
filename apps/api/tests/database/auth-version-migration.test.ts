import { describe, expect, it, vi } from "vitest";
import { Double, Int32, Long, Decimal128 } from "mongodb";
import {
  classifyAuthVersionDocument,
  countAuthVersions,
  createAtomicAuthVersionUpdate,
  executeAuthVersionBackfill,
  verifyAuthenticationMigration,
  type AuthVersionCollection,
  type AuthVersionCounts
} from "../../src/database/auth-version-migration.js";
import {
  getMigrationExitCode,
  parseMode,
  runMigrationCommand
} from "../../scripts/auth-version-migration.js";

function emptyCounts(): AuthVersionCounts {
  return {
    total: 0,
    missing: 0,
    null: 0,
    malformed: 0,
    negative: 0,
    valid: 0
  };
}

function mockCollection(documents: Record<string, unknown>[]): {
  collection: AuthVersionCollection;
  updateMany: ReturnType<typeof vi.fn>;
} {
  const updateMany = vi.fn(async () => ({ modifiedCount: 0 }));
  const collection: AuthVersionCollection = {
    find: () => ({
      async *[Symbol.asyncIterator]() {
        for (const document of documents) {
          yield document;
        }
      }
    }),
    updateMany
  };

  return { collection, updateMany };
}

describe("authVersion migration", () => {
  it("independently classifies missing, null, malformed, negative and valid values", async () => {
    const { collection } = mockCollection([
      {},
      { authVersion: null },
      { authVersion: "1" },
      { authVersion: 1.5 },
      { authVersion: -1 },
      { authVersion: 0 },
      { authVersion: 42 }
    ]);

    const counts = await countAuthVersions(collection);

    expect(counts).toEqual({
      total: 7,
      missing: 1,
      null: 1,
      malformed: 2,
      negative: 1,
      valid: 2
    });
  });

  it("fails verification for any missing or invalid authVersion", async () => {
    const { collection } = mockCollection([
      { authVersion: 0 },
      { authVersion: null }
    ]);

    const verification = await verifyAuthenticationMigration(collection);

    expect(verification.ready).toBe(false);
    expect(verification.counts.valid).toBe(1);
  });

  it("stops execution for negative or malformed values", async () => {
    const { collection } = mockCollection([
      { authVersion: 0 },
      { authVersion: -1 }
    ]);

    await expect(executeAuthVersionBackfill(collection)).rejects.toThrow(
      "Authentication migration stopped"
    );
  });

  it("uses a conditional update and majority acknowledged write concern", async () => {
    const { collection, updateMany } = mockCollection([
      { authVersion: 0 },
      {}
    ]);

    await executeAuthVersionBackfill(collection);

    expect(updateMany).toHaveBeenCalledWith(
      {
        $or: [
          { authVersion: { $exists: false } },
          { authVersion: null }
        ]
      },
      { $set: { authVersion: 0 } },
      {
        writeConcern: { w: "majority" },
        acknowledged: true
      }
    );
  });

  it("is idempotent because only missing and null values are updated", async () => {
    const { collection, updateMany } = mockCollection([
      { authVersion: 0 },
      { authVersion: 7 }
    ]);

    await executeAuthVersionBackfill(collection);

    expect(updateMany).toHaveBeenCalledOnce();
  });

  it("classifies NaN and valid positive integers safely", () => {
    const counts = emptyCounts();

    classifyAuthVersionDocument({ authVersion: Number.NaN }, counts);
    classifyAuthVersionDocument({ authVersion: 12 }, counts);

    expect(counts.valid).toBe(1);
    expect(counts.malformed).toBe(1);
  });

  it("creates one atomic MongoDB update for security transitions", () => {
    expect(
      createAtomicAuthVersionUpdate({
        passwordHash: "$argon2id$synthetic"
      })
    ).toEqual({
      $set: { passwordHash: "$argon2id$synthetic" },
      $inc: { authVersion: 1 }
    });
  });

  it("accepts BSON integer values and rejects unsafe or fractional values", async () => {
    const { collection } = mockCollection([
      { authVersion: new Int32(5) },
      { authVersion: Long.fromNumber(42) },
      { authVersion: new Double(7) },
      { authVersion: new Decimal128("9") },
      { authVersion: Long.fromString("9007199254740992") },
      { authVersion: new Double(1.5) },
      { authVersion: new Decimal128("-3") }
    ]);

    const counts = await countAuthVersions(collection);

    expect(counts.valid).toBe(4);
    expect(counts.malformed).toBe(2);
    expect(counts.negative).toBe(1);
  });

  it("rejects BSON and JavaScript non-finite and fractional values", async () => {
    const { collection } = mockCollection([
      { authVersion: new Double(Number.NaN) },
      { authVersion: new Double(Number.POSITIVE_INFINITY) },
      { authVersion: new Double(Number.NEGATIVE_INFINITY) },
      { authVersion: new Double(-1.5) },
      { authVersion: new Decimal128("-0.1") },
      { authVersion: Number.POSITIVE_INFINITY },
      { authVersion: Number.NEGATIVE_INFINITY },
      { authVersion: -1.5 }
    ]);

    const counts = await countAuthVersions(collection);

    expect(counts.valid).toBe(0);
    expect(counts.malformed + counts.negative).toBe(8);
  });

  it("dry-run and verify make zero writes", async () => {
    const { collection, updateMany } = mockCollection([
      { authVersion: 0 }
    ]);

    const dryRun = await runMigrationCommand("dry-run", collection);
    const verify = await runMigrationCommand("verify", collection);

    expect(dryRun.success).toBe(true);
    expect(verify.success).toBe(true);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("second execution reports zero modified records", async () => {
    const documents = [{ authVersion: 0 }, { authVersion: 3 }];
    const updateMany = vi.fn(async () => ({ modifiedCount: 0 }));
    const collection: AuthVersionCollection = {
      find: () => ({
        async *[Symbol.asyncIterator]() {
          for (const document of documents) {
            yield document;
          }
        }
      }),
      updateMany
    };

    const result = await runMigrationCommand("execute", collection);

    expect(result.success).toBe(true);
    expect(result.output.modifiedCount).toBe(0);
  });

  it("post-execution verification returns failure for remaining invalid records", async () => {
    const documents: Record<string, unknown>[] = [
      { authVersion: 0 },
      { authVersion: null }
    ];
    const updateMany = vi.fn(async () => {
      documents[1] = { authVersion: "still-invalid" };
      return { modifiedCount: 1 };
    });
    const collection: AuthVersionCollection = {
      find: () => ({
        async *[Symbol.asyncIterator]() {
          for (const document of documents) {
            yield document;
          }
        }
      }),
      updateMany
    };

    const result = await runMigrationCommand("execute", collection);

    expect(result.success).toBe(false);
  });

  it("parses CLI modes and maps verification failures to non-zero exit codes", () => {
    expect(parseMode([])).toBe("dry-run");
    expect(parseMode(["--execute"])).toBe("execute");
    expect(parseMode(["--verify"])).toBe("verify");
    expect(() => parseMode(["--execute", "--verify"])).toThrow();
    expect(getMigrationExitCode(false)).toBe(0);
    expect(getMigrationExitCode(true)).toBe(2);
  });

  it("rejects unknown, duplicate and conflicting CLI arguments", () => {
    expect(() => parseMode(["--bogus"])).toThrow(
      "Unknown migration argument"
    );
    expect(() => parseMode(["--execute", "--execute"])).toThrow();
    expect(() => parseMode(["--execute", "--verify"])).toThrow();
  });
});
