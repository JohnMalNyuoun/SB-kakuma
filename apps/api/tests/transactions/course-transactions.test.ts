import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import {
  CourseModel,
  type CourseDocument
} from "../../src/modules/courses/models/course.model.js";
import { CourseReviewEventModel } from "../../src/modules/courses/models/course-review-event.model.js";
import { appendCourseReviewEvent } from "../../src/modules/courses/repositories/course-review-event.repository.js";
import type { CourseReviewEventInput } from "../../src/modules/courses/course-review-event.js";

const TEST_DATABASE_PREFIX = "skillbridge2_transaction_test_";
const createdCourseIds: Types.ObjectId[] = [];

let replicaSet: MongoMemoryReplSet | undefined;
let databaseName: string;

function submissionEvent(
  course: CourseDocument,
  actorAccountId: Types.ObjectId,
  occurredAt: Date
): CourseReviewEventInput {
  return {
    courseId: course._id,
    actorAccountId,
    eventType: "submitted",
    previousStatus: course.status === "rejected" ? "rejected" : "draft",
    newStatus: "submitted",
    occurredAt,
    submissionSnapshot: {
      ownerAccountId: course.ownerAccountId,
      title: course.title,
      description: course.description,
      learningObjectives: course.learningObjectives,
      category: course.category,
      level: course.level,
      language: course.language,
      learningMode: course.learningMode
    }
  };
}

async function createDraftCourse(): Promise<CourseDocument> {
  const course = await CourseModel.create({
    ownerAccountId: new Types.ObjectId(),
    title: `Transaction test ${randomUUID()}`,
    description: "Course used only by the transaction integration suite.",
    learningObjectives: ["Verify atomic course review persistence."],
    category: "Testing",
    level: "Beginner",
    language: "en",
    learningMode: "online",
    status: "draft"
  });
  createdCourseIds.push(course._id);
  return course;
}

async function submitCourse(
  course: CourseDocument
): Promise<Types.ObjectId> {
  const session = await mongoose.startSession();
  const actorAccountId = new Types.ObjectId();
  let submissionEventId: Types.ObjectId | undefined;

  try {
    await session.withTransaction(async () => {
      const update = await CourseModel.updateOne(
        { _id: course._id, status: "draft" },
        { $set: { status: "submitted", submittedAt: new Date() } },
        { session, runValidators: true }
      ).exec();

      if (update.modifiedCount !== 1) {
        throw new Error("Expected draft course to transition to submitted.");
      }

      const event = await appendCourseReviewEvent(
        submissionEvent(course, actorAccountId, new Date()),
        session
      );
      submissionEventId = event._id;
    });
  } finally {
    await session.endSession();
  }

  if (!submissionEventId) {
    throw new Error("Course submission transaction created no review event.");
  }

  return submissionEventId;
}

describe("real MongoDB course transactions", () => {
  beforeAll(async () => {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Transaction integration tests refuse production mode.");
    }

    databaseName = `${TEST_DATABASE_PREFIX}${randomUUID().replace(/-/g, "")}`;
    if (
      !databaseName.startsWith(TEST_DATABASE_PREFIX) ||
      databaseName === "skillbridge2" ||
      databaseName === "skillbridge2_demo"
    ) {
      throw new Error("Refusing to use a non-test transaction database.");
    }

    replicaSet = await MongoMemoryReplSet.create({
      replSet: { count: 1 }
    });
    await replicaSet.waitUntilRunning();
    await mongoose.connect(replicaSet.getUri(databaseName), {
      dbName: databaseName
    });

    const database = mongoose.connection.db;
    if (!database) {
      throw new Error("MongoDB test connection has no selected database.");
    }

    const hello = await database.admin().command({ hello: 1 });
    if (typeof hello.setName !== "string") {
      throw new Error("Transaction tests require a MongoDB replica set.");
    }

    await Promise.all([
      CourseModel.createCollection(),
      CourseReviewEventModel.createCollection()
    ]);
  }, 300_000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && createdCourseIds.length > 0) {
      await CourseReviewEventModel.deleteMany({
        courseId: { $in: createdCourseIds }
      }).exec();
      await CourseModel.deleteMany({
        _id: { $in: createdCourseIds }
      }).exec();
    }

    await mongoose.disconnect();
    await replicaSet?.stop();
  }, 30_000);

  it("commits the conditional course transition and audit event together", async () => {
    const course = await createDraftCourse();
    await submitCourse(course);

    const [persistedCourse, eventCount] = await Promise.all([
      CourseModel.findById(course._id).exec(),
      CourseReviewEventModel.countDocuments({
        courseId: course._id,
        eventType: "submitted"
      }).exec()
    ]);

    expect(persistedCourse?.status).toBe("submitted");
    expect(eventCount).toBe(1);
  });

  it("rolls back both course and audit writes after an intentional failure", async () => {
    const course = await createDraftCourse();
    const session = await mongoose.startSession();
    const actorAccountId = new Types.ObjectId();
    const intentionalFailure = new Error("intentional transaction abort");

    try {
      await expect(
        session.withTransaction(async () => {
          await CourseModel.updateOne(
            { _id: course._id, status: "draft" },
            { $set: { status: "submitted", submittedAt: new Date() } },
            { session, runValidators: true }
          ).exec();
          await appendCourseReviewEvent(
            submissionEvent(course, actorAccountId, new Date()),
            session
          );
          throw intentionalFailure;
        })
      ).rejects.toBe(intentionalFailure);
    } finally {
      await session.endSession();
    }

    const [persistedCourse, eventCount] = await Promise.all([
      CourseModel.findById(course._id).exec(),
      CourseReviewEventModel.countDocuments({
        courseId: course._id
      }).exec()
    ]);

    expect(persistedCourse?.status).toBe("draft");
    expect(eventCount).toBe(0);
  });

  it("allows only one concurrent conditional review transition to commit", async () => {
    const course = await createDraftCourse();
    const submissionEventId = await submitCourse(course);

    const startReview = async (): Promise<void> => {
      const session = await mongoose.startSession();

      try {
        await session.withTransaction(async () => {
          const update = await CourseModel.updateOne(
            { _id: course._id, status: "submitted" },
            { $set: { status: "under_review" } },
            { session, runValidators: true }
          ).exec();

          if (update.modifiedCount !== 1) {
            throw new Error("Course review transition conflict.");
          }

          await appendCourseReviewEvent(
            {
              courseId: course._id,
              actorAccountId: new Types.ObjectId(),
              eventType: "review_started",
              previousStatus: "submitted",
              newStatus: "under_review",
              occurredAt: new Date(),
              submissionEventId
            },
            session
          );
        });
      } finally {
        await session.endSession();
      }
    };

    const outcomes = await Promise.allSettled([
      startReview(),
      startReview()
    ]);
    const losingTransition = outcomes.find(
      ({ status }) => status === "rejected"
    );
    const [persistedCourse, reviewStartedCount] = await Promise.all([
      CourseModel.findById(course._id).exec(),
      CourseReviewEventModel.countDocuments({
        courseId: course._id,
        eventType: "review_started"
      }).exec()
    ]);

    expect(outcomes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter(({ status }) => status === "rejected")).toHaveLength(1);
    expect(losingTransition?.status).toBe("rejected");
    if (losingTransition?.status === "rejected") {
      expect(losingTransition.reason).toMatchObject({
        message: "Course review transition conflict."
      });
    }
    expect(persistedCourse?.status).toBe("under_review");
    expect(reviewStartedCount).toBe(1);
  });
});
