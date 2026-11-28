import type {
  AttendanceCheckInResult,
  CertificateRecord,
  CurrentUserAccount,
  AccountProfileRecord,
  InstructorProfileUpdate,
  PhysicalClassCreateResult,
  PhysicalClassRecord,
  StudentNotificationPage,
  StudentNotificationRecord
} from "@skillbridge/shared";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/app.js";
import { loadConfig } from "../../../src/config/env.js";
import type { CertificateRouteServices } from "../../../src/modules/certificates/routes/certificate.routes.js";
import type { StudentNotificationRouteServices } from "../../../src/modules/notifications/routes/student-notification.routes.js";
import type { PhysicalClassRouteServices } from "../../../src/modules/physical-classes/routes/physical-class.routes.js";
import type { LearnerProfileRouteServices } from "../../../src/modules/profile/routes/learner-profile.routes.js";

const learnerId = "65a1b2c3d4e5f67890123456";
const instructorId = "65a1b2c3d4e5f67890123457";
const classId = "65a1b2c3d4e5f67890123458";
const recordId = "65a1b2c3d4e5f67890123459";
const courseId = "65a1b2c3d4e5f67890123460";
const signingSecret = Buffer.from(
  "0123456789abcdef0123456789abcdef"
).toString("base64url");

const account = (id: string, role: "learner" | "instructor") => ({
  id,
  email: `${role}@example.org`,
  displayName: role,
  role,
  status: "active",
  authVersion: 1,
  emailVerifiedAt: new Date("2026-11-01T00:00:00.000Z"),
  platformAdminMfaEnabled: false
}) as const;

const notification: StudentNotificationRecord = {
  id: recordId,
  type: "enrollment",
  title: "Course enrollment confirmed",
  message: "You are enrolled.",
  createdAt: "2026-11-27T00:00:00.000Z"
};
const notificationPage: StudentNotificationPage = {
  items: [notification],
  unreadCount: 1
};
const physicalClass: PhysicalClassRecord = {
  id: classId,
  courseId,
  courseTitle: "Foundations",
  title: "Opening session",
  startsAt: "2026-12-01T10:00:00.000Z",
  endsAt: "2026-12-01T11:00:00.000Z",
  location: "Room 1"
};
const certificate: CertificateRecord = {
  id: recordId,
  courseId,
  courseTitle: "Foundations",
  learnerName: "learner",
  issuedAt: "2026-11-27T00:00:00.000Z",
  verificationId: "123e4567-e89b-42d3-a456-426614174000"
};

function createTestApp() {
  const config = loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/skillbridge2-test",
    CORS_ORIGIN: "http://localhost:5173",
    AUTHENTICATION_ENABLED: "true",
    JWT_SIGNING_SECRET: signingSecret
  });
  const notificationServices: StudentNotificationRouteServices = {
    list: vi.fn(async () => notificationPage),
    markRead: vi.fn(async () => ({ ...notification, readAt: "2026-11-27T01:00:00.000Z" })),
    markAllRead: vi.fn(async () => undefined)
  };
  const physicalClassServices: PhysicalClassRouteServices = {
    listForLearner: vi.fn(async () => [physicalClass]),
    listForInstructor: vi.fn(async () => [physicalClass]),
    create: vi.fn(async (): Promise<PhysicalClassCreateResult> => ({
      class: physicalClass,
      attendanceCode: "abcdefghijklmnopqr"
    })),
    checkIn: vi.fn(async (): Promise<AttendanceCheckInResult> => ({
      classId,
      classTitle: physicalClass.title,
      courseTitle: physicalClass.courseTitle,
      status: "present",
      checkedInAt: "2026-12-01T10:00:00.000Z"
    }))
  };
  const certificateServices: CertificateRouteServices = {
    list: vi.fn(async () => [certificate]),
    verify: vi.fn(async () => certificate)
  };
  const profileServices: LearnerProfileRouteServices = {
    updateProfile: vi.fn(async (_id: string, fullName: string): Promise<CurrentUserAccount> => ({
      id: learnerId,
      email: "learner@example.org",
      fullName,
      role: "learner",
      status: "active",
      emailVerified: true
    })),
    changePassword: vi.fn(async () => undefined),
    getProfile: vi.fn(async (_id: string, role: CurrentUserAccount["role"]): Promise<AccountProfileRecord> => ({
      id: role === "instructor" ? instructorId : learnerId,
      email: `${role}@example.org`,
      fullName: role,
      role,
      status: "active",
      emailVerified: true,
      ...(role === "instructor" ? {
        professionalTitle: "Engineer",
        biography: "A practical instructor biography.",
        teachingExperience: "",
        teachingSubjects: ["Programming"]
      } : {})
    })),
    updateInstructorProfile: vi.fn(async (_id: string, input: InstructorProfileUpdate): Promise<AccountProfileRecord> => {
      const { teachingExperience, ...profile } = input;
      return {
        id: instructorId,
        email: "instructor@example.org",
        ...profile,
        ...(teachingExperience !== undefined ? { teachingExperience } : {}),
        fullName: input.fullName,
        role: "instructor",
        status: "active",
        emailVerified: true
      };
    })
  };
  const app = createApp({
    config,
    isDatabaseConnected: () => true,
    isAuthenticationMigrationReady: () => true,
    verifyAccessToken: async (token) => ({
      subject: token === "instructor-token" ? instructorId : learnerId,
      role: token === "instructor-token" ? "instructor" : "learner",
      authVersion: 1
    }),
    findAuthenticatedAccount: async (id) =>
      id === instructorId
        ? account(instructorId, "instructor")
        : id === learnerId
          ? account(learnerId, "learner")
          : null,
    certificateServices,
    studentNotificationServices: notificationServices,
    physicalClassServices,
    learnerProfileServices: profileServices
  });
  return {
    app,
    certificateServices,
    notificationServices,
    physicalClassServices,
    profileServices
  };
}

describe("learner feature routes", () => {
  it("scopes notification reads to the authenticated learner", async () => {
    const { app, notificationServices } = createTestApp();

    await request(app)
      .get("/api/v1/notifications/me")
      .set("Authorization", "Bearer learner-token")
      .expect(200);
    await request(app)
      .patch(`/api/v1/notifications/me/${recordId}/read`)
      .set("Authorization", "Bearer learner-token")
      .expect(200);

    expect(notificationServices.list).toHaveBeenCalledWith(learnerId);
    expect(notificationServices.markRead).toHaveBeenCalledWith(learnerId, recordId);
  });

  it("allows only instructor-authenticated class scheduling through the route", async () => {
    const { app, physicalClassServices } = createTestApp();
    const input = {
      courseId,
      title: "Opening session",
      startsAt: "2026-12-01T10:00:00.000Z",
      endsAt: "2026-12-01T11:00:00.000Z",
      location: "Room 1"
    };

    await request(app)
      .post("/api/v1/physical-classes")
      .set("Authorization", "Bearer instructor-token")
      .send(input)
      .expect(201);
    await request(app)
      .post("/api/v1/physical-classes")
      .set("Authorization", "Bearer learner-token")
      .send(input)
      .expect(403);

    expect(physicalClassServices.create).toHaveBeenCalledWith(instructorId, input);
  });

  it("exposes certificate verification while keeping the learner list authenticated", async () => {
    const { app, certificateServices } = createTestApp();

    await request(app)
      .get(`/api/v1/certificates/verify/${certificate.verificationId}`)
      .expect(200);
    await request(app)
      .get("/api/v1/certificates/me")
      .set("Authorization", "Bearer learner-token")
      .expect(200);
    await request(app).get("/api/v1/certificates/me").expect(401);

    expect(certificateServices.verify).toHaveBeenCalledWith(certificate.verificationId);
    expect(certificateServices.list).toHaveBeenCalledWith(learnerId);
  });

  it("validates and applies learner profile changes through authenticated routes", async () => {
    const { app, profileServices } = createTestApp();

    await request(app)
      .patch("/api/v1/profile/me")
      .set("Authorization", "Bearer learner-token")
      .send({ fullName: "Updated Learner" })
      .expect(200);
    await request(app)
      .patch("/api/v1/profile/me")
      .set("Authorization", "Bearer learner-token")
      .send({ fullName: "x", role: "platform_admin" })
      .expect(400);

    expect(profileServices.updateProfile).toHaveBeenCalledWith(learnerId, "Updated Learner");
  });
});
