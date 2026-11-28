import { randomUUID } from "node:crypto";
import mongoose, { type Connection } from "mongoose";

const DEMO_DATABASE_NAME = "skillbridge2_demo";
const VERIFICATION_DATABASE_NAME = "skillbridge2_demo_txverify";

interface ProbeRecord {
  runId: string;
  kind: string;
  status?: string;
  actor?: string;
}

interface DemoTransactionConfiguration {
  verificationUri: string;
}

function parseMongoUri(
  name: string,
  value: string | undefined,
  expectedDatabase: string
): URL {
  if (!value) {
    throw new Error(`${name} is required.`);
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid MongoDB URI.`);
  }

  if (
    parsed.protocol !== "mongodb:" &&
    parsed.protocol !== "mongodb+srv:"
  ) {
    throw new Error(`${name} must use a MongoDB URI scheme.`);
  }

  const databaseName = decodeURIComponent(
    parsed.pathname.replace(/^\/+/, "")
  );
  if (databaseName !== expectedDatabase) {
    throw new Error(`${name} must target ${expectedDatabase}.`);
  }

  return parsed;
}

function readConfiguration(): DemoTransactionConfiguration {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Transaction verification is disabled in production.");
  }
  if (
    process.env.NODE_ENV !== "demo" ||
    process.env.DEMO_MODE !== "true"
  ) {
    throw new Error("Set NODE_ENV=demo and DEMO_MODE=true to continue.");
  }
  if (process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI must not be set for demo verification.");
  }

  const demo = parseMongoUri(
    "DEMO_MONGODB_URI",
    process.env.DEMO_MONGODB_URI,
    DEMO_DATABASE_NAME
  );
  const verification = parseMongoUri(
    "DEMO_TRANSACTION_TEST_URI",
    process.env.DEMO_TRANSACTION_TEST_URI,
    VERIFICATION_DATABASE_NAME
  );

  if (demo.host.toLowerCase() !== verification.host.toLowerCase()) {
    throw new Error(
      "The verification database must use the same MongoDB deployment host as the demo database."
    );
  }

  return { verificationUri: verification.href };
}

async function verifyCommit(connection: Connection, runId: string): Promise<void> {
  const database = connection.db;
  if (!database) {
    throw new Error("Verification connection has no selected database.");
  }

  const first = database.collection<ProbeRecord>("transaction_probe_first");
  const second = database.collection<ProbeRecord>("transaction_probe_second");
  const session = await connection.startSession();
  try {
    await session.withTransaction(async () => {
      await first.insertOne({ runId, kind: "commit" }, { session });
      await second.insertOne({ runId, kind: "commit" }, { session });
    });
  } finally {
    await session.endSession();
  }

  const [firstResult, secondResult] = await Promise.all([
    first.findOne({ runId, kind: "commit" }),
    second.findOne({ runId, kind: "commit" })
  ]);
  if (!firstResult || !secondResult) {
    throw new Error("Transaction commit did not persist both writes.");
  }
}

async function verifyRollback(
  connection: Connection,
  runId: string
): Promise<void> {
  const database = connection.db;
  if (!database) {
    throw new Error("Verification connection has no selected database.");
  }

  const first = database.collection<ProbeRecord>("transaction_probe_first");
  const second = database.collection<ProbeRecord>("transaction_probe_second");
  const session = await connection.startSession();
  const intentionalFailure = new Error("intentional transaction abort");

  try {
    try {
      await session.withTransaction(async () => {
        await first.insertOne({ runId, kind: "rollback" }, { session });
        await second.insertOne({ runId, kind: "rollback" }, { session });
        throw intentionalFailure;
      });
    } catch (error) {
      if (error !== intentionalFailure) {
        throw error;
      }
    }
  } finally {
    await session.endSession();
  }

  const [firstResult, secondResult] = await Promise.all([
    first.findOne({ runId, kind: "rollback" }),
    second.findOne({ runId, kind: "rollback" })
  ]);
  if (firstResult || secondResult) {
    throw new Error("Aborted transaction left a partial write visible.");
  }
}

async function verifyConcurrentTransition(
  connection: Connection,
  runId: string
): Promise<void> {
  const database = connection.db;
  if (!database) {
    throw new Error("Verification connection has no selected database.");
  }

  const states = database.collection<ProbeRecord>("transaction_probe_states");
  const events = database.collection<ProbeRecord>("transaction_probe_events");
  await states.insertOne({
    runId,
    kind: "conditional-transition",
    status: "submitted"
  });

  const transition = async (actor: string): Promise<void> => {
    const session = await connection.startSession();
    try {
      await session.withTransaction(async () => {
        const update = await states.updateOne(
          { runId, kind: "conditional-transition", status: "submitted" },
          { $set: { status: "under_review" } },
          { session }
        );
        if (update.modifiedCount !== 1) {
          throw new Error("Conditional transition conflict.");
        }
        await events.insertOne(
          { runId, kind: "review-started", actor },
          { session }
        );
      });
    } finally {
      await session.endSession();
    }
  };

  const outcomes = await Promise.allSettled([
    transition("reviewer-one"),
    transition("reviewer-two")
  ]);
  const losingTransition = outcomes.find(
    ({ status }) => status === "rejected"
  );
  const [state, eventCount] = await Promise.all([
    states.findOne({ runId, kind: "conditional-transition" }),
    events.countDocuments({ runId, kind: "review-started" })
  ]);
  if (
    outcomes.filter(({ status }) => status === "fulfilled").length !== 1 ||
    outcomes.filter(({ status }) => status === "rejected").length !== 1 ||
    losingTransition?.status !== "rejected" ||
    !(losingTransition.reason instanceof Error) ||
    losingTransition.reason.message !== "Conditional transition conflict." ||
    state?.status !== "under_review" ||
    eventCount !== 1
  ) {
    throw new Error("Concurrent conditional transition was not atomic.");
  }
}

async function cleanRunRecords(
  connection: Connection,
  runId: string
): Promise<void> {
  const database = connection.db;
  if (!database) {
    return;
  }

  await Promise.all(
    [
      "transaction_probe_first",
      "transaction_probe_second",
      "transaction_probe_states",
      "transaction_probe_events"
    ].map((collectionName) =>
      database.collection(collectionName).deleteMany({ runId })
    )
  );
}

async function verifyDemoTransactions(): Promise<void> {
  const configuration = readConfiguration();
  const connection = mongoose.createConnection();
  const runId = randomUUID();
  let connected = false;
  let topology: string | null = null;

  try {
    await connection.openUri(configuration.verificationUri, {
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 10_000
    });
    connected = true;

    const database = connection.db;
    if (!database) {
      throw new Error("Verification connection has no selected database.");
    }
    const hello = await database.admin().command({ hello: 1 });
    topology =
      typeof hello.setName === "string"
        ? "replica set"
        : hello.msg === "isdbgrid"
          ? "sharded cluster"
          : null;
    if (!topology) {
      throw new Error(
        "MongoDB deployment is neither a replica set nor a sharded cluster."
      );
    }

    await verifyCommit(connection, runId);
    await verifyRollback(connection, runId);
    await verifyConcurrentTransition(connection, runId);
  } finally {
    if (connected) {
      await cleanRunRecords(connection, runId);
    }
    await connection.close();
  }

  if (!topology) {
    throw new Error("MongoDB transaction topology was not verified.");
  }
  console.log(`Topology: ${topology}`);
  console.log(`Database: ${VERIFICATION_DATABASE_NAME}`);
  console.log("Commit: passed");
  console.log("Rollback and no-partial-write check: passed");
  console.log("Concurrent conditional transition: passed");
  console.log("Credentials and connection URIs were not displayed.");
}

void verifyDemoTransactions().catch((error: unknown) => {
  const errorType =
    error instanceof Error ? error.name : "Unknown transaction verification error";
  console.error(`Demo transaction verification failed (${errorType}).`);
  process.exitCode = 1;
});
