import { Decimal128, Double, Int32, Long } from "mongodb";

export interface AuthVersionCounts {
  total: number;
  missing: number;
  null: number;
  malformed: number;
  negative: number;
  valid: number;
}

export interface AuthVersionDocument {
  authVersion?: unknown;
}

export interface AuthVersionCollection {
  find(filter: Record<string, never>, options: { projection: Record<string, number> }): AsyncIterable<AuthVersionDocument>;
  updateMany(
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    options: Record<string, unknown>
  ): Promise<{ modifiedCount?: number }>;
}

function parseDecimalInteger(value: Decimal128):
  "malformed" | "negative" | "valid" {
  const text = value.toString().trim();
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);

  if (!match) {
    return "malformed";
  }

  const sign = match[1] === "-" ? -1 : 1;
  const coefficient = `${match[2] ?? ""}${match[3] ?? ""}`;
  const fractionLength = match[3]?.length ?? 0;
  const exponent = match[4] ? Number.parseInt(match[4], 10) : 0;

  if (!Number.isSafeInteger(exponent)) {
    return "malformed";
  }

  const scale = exponent - fractionLength;
  let integerDigits: string;

  if (scale >= 0) {
    integerDigits = `${coefficient}${"0".repeat(scale)}`;
  } else {
    const removeCount = -scale;
    if (removeCount > coefficient.length) {
      const leadingCoefficient = coefficient.replace(/^0+/, "");
      if (leadingCoefficient === "") {
        integerDigits = "0";
      } else {
        if (sign < 0) {
          return "negative";
        }
        return "malformed";
      }
    } else {
      const cutIndex = coefficient.length - removeCount;
      if (cutIndex <= 0) {
        if (sign < 0) {
          return "negative";
        }
        return "malformed";
      }
      if (!/^0*$/.test(coefficient.slice(cutIndex))) {
        if (sign < 0) {
          return "negative";
        }
        return "malformed";
      }
      integerDigits =
        coefficient.slice(0, cutIndex).replace(/^0+/, "") || "0";
    }
  }

  let integer: bigint;
  try {
    integer = BigInt(integerDigits);
  } catch {
    return "malformed";
  }
  if (sign < 0) {
    return integer === 0n ? "valid" : "negative";
  }

  return integer <= BigInt(Number.MAX_SAFE_INTEGER)
    ? "valid"
    : "malformed";
}

function classifyBsonNumber(value: unknown):
  "malformed" | "negative" | "valid" | "ordinary" {
  if (typeof value === "number") {
    return "ordinary";
  }

  if (value instanceof Int32) {
    const numberValue = value.valueOf();
    if (numberValue < 0) {
      return "negative";
    }
    if (
      Number.isSafeInteger(numberValue) &&
      Number.isInteger(numberValue)
    ) {
      return "valid";
    }
    return "malformed";
  }

  if (value instanceof Long) {
    if (value.isNegative()) {
      return "negative";
    }
    const numberValue = value.toNumber();
    if (
      Number.isSafeInteger(numberValue) &&
      Number.isInteger(numberValue) &&
      BigInt(value.toString()) <= BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      return "valid";
    }
    return "malformed";
  }

  if (value instanceof Double) {
    const numberValue = value.valueOf();
    if (
      Number.isFinite(numberValue) &&
      Number.isSafeInteger(numberValue) &&
      numberValue >= 0
    ) {
      return "valid";
    }
    if (
      Number.isFinite(numberValue) &&
      Number.isInteger(numberValue) &&
      numberValue < 0 &&
      Number.isSafeInteger(Math.abs(numberValue))
    ) {
      return "negative";
    }
    return "malformed";
  }

  if (value instanceof Decimal128) {
    return parseDecimalInteger(value);
  }

  return "malformed";
}

export function classifyAuthVersionDocument(
  document: AuthVersionDocument,
  counts: AuthVersionCounts
): void {
  counts.total += 1;

  if (!Object.prototype.hasOwnProperty.call(document, "authVersion")) {
    counts.missing += 1;
    return;
  }

  const value = document.authVersion;

  if (value === null) {
    counts.null += 1;
    return;
  }

  const bsonClassification = classifyBsonNumber(value);

  if (bsonClassification === "malformed") {
    counts.malformed += 1;
    return;
  }

  if (bsonClassification === "negative") {
    counts.negative += 1;
    return;
  }

  if (bsonClassification === "valid") {
    counts.valid += 1;
    return;
  }

  if (typeof value === "number") {
    if (value < 0) {
      if (
        Number.isFinite(value) &&
        Number.isInteger(value) &&
        Number.isSafeInteger(Math.abs(value))
      ) {
        counts.negative += 1;
        return;
      }
      counts.malformed += 1;
      return;
    }
    if (
      !Number.isFinite(value) ||
      !Number.isInteger(value) ||
      !Number.isSafeInteger(value)
    ) {
      counts.malformed += 1;
      return;
    }
    counts.valid += 1;
    return;
  }
}

export async function countAuthVersions(
  collection: AuthVersionCollection
): Promise<AuthVersionCounts> {
  const counts: AuthVersionCounts = {
    total: 0,
    missing: 0,
    null: 0,
    malformed: 0,
    negative: 0,
    valid: 0
  };

  const documents = collection.find(
    {},
    { projection: { authVersion: 1 } }
  );

  for await (const document of documents) {
    classifyAuthVersionDocument(document, counts);
  }

  return counts;
}

export function isAuthVersionMigrationSuccessful(
  counts: AuthVersionCounts
): boolean {
  return (
    counts.missing === 0 &&
    counts.null === 0 &&
    counts.malformed === 0 &&
    counts.negative === 0 &&
    counts.valid === counts.total
  );
}

export async function verifyAuthenticationMigration(
  collection: AuthVersionCollection
): Promise<{ counts: AuthVersionCounts; ready: boolean }> {
  const counts = await countAuthVersions(collection);

  return {
    counts,
    ready: isAuthVersionMigrationSuccessful(counts)
  };
}

export async function executeAuthVersionBackfill(
  collection: AuthVersionCollection
): Promise<{ counts: AuthVersionCounts; modifiedCount: number }> {
  const counts = await countAuthVersions(collection);

  if (counts.malformed > 0 || counts.negative > 0) {
    throw new Error(
      "Authentication migration stopped: malformed or negative authVersion values exist."
    );
  }

  const result = await collection.updateMany(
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

  return {
    counts,
    modifiedCount: result.modifiedCount ?? 0
  };
}

export function createAtomicAuthVersionUpdate<T extends object>(
  accountChanges: T
): { $set: T; $inc: { authVersion: 1 } } {
  return {
    $set: accountChanges,
    $inc: { authVersion: 1 }
  };
}
