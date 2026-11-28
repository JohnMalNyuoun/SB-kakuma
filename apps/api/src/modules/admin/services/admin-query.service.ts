import type {
  AdminActivityQuery,
  AdminActivityRecord,
  AdminCourseDetail,
  AdminCourseQuery,
  AdminCourseRecord,
  AdminCourseReviewEventRecord,
  AdminDashboardData,
  AdminDashboardMetrics,
  AdminInstitutionDetail,
  AdminInstitutionMembershipRecord,
  AdminInstitutionMembershipQuery,
  AdminInstitutionQuery,
  AdminInstitutionRecord,
  AdminSettingsRecord,
  AdminUserQuery,
  AdminUserRecord,
  PaginatedResponse
} from "@skillbridge/shared";
import type { FilterQuery, PipelineStage, Types } from "mongoose";
import { Types as MongooseTypes } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel, type Account } from "../../identity/models/account.model.js";
import { ApplicationModel } from "../../applications/models/application.model.js";
import { CourseModel, type Course } from "../../courses/models/course.model.js";
import {
  listCourseReviewEvents
} from "../../courses/repositories/course-review-event.repository.js";
import { InstitutionModel, type Institution } from "../../institutions/models/institution.model.js";
import {
  InstitutionMembershipModel,
  type InstitutionMembership
} from "../../membership/models/institution-membership.model.js";
import { AdminAuditEventModel } from "../models/admin-audit-event.model.js";
import { PlatformAdminProvisioningEventModel } from "../../identity/models/platform-admin-provisioning-event.model.js";
import { PlatformSettingsModel } from "../models/platform-settings.model.js";
import { EnrollmentModel } from "../../enrollments/models/enrollment.model.js";
import {
  listAdminApplications
} from "./admin-application.service.js";

const QUERY_TIMEOUT_MS = 3000;

type AccountRow = Pick<
  Account,
  "email" | "displayName" | "role" | "status" | "emailVerifiedAt"
> & {
  _id: Types.ObjectId;
  createdAt?: Date;
};

type CourseRow = Pick<
  Course,
  | "ownerAccountId"
  | "institutionId"
  | "title"
  | "description"
  | "learningObjectives"
  | "category"
  | "level"
  | "language"
  | "learningMode"
  | "status"
  | "submittedAt"
  | "publishedAt"
  | "rejectionReason"
> & {
  _id: Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
};

type InstitutionRow = Pick<Institution, "displayName" | "status"> & {
  _id: Types.ObjectId;
  createdAt?: Date;
};

type ActivityRow = {
  _id: Types.ObjectId;
  actorAccountId?: Types.ObjectId | null;
  actorLabel?: string;
  action: string;
  targetType: string;
  targetId: string;
  occurredAt: Date;
  reason?: string;
};

type MembershipAggregateRow = {
  _id: Types.ObjectId;
  status: InstitutionMembership["status"];
  permissions: InstitutionMembership["permissions"];
  account: {
    _id: Types.ObjectId;
    email: string;
    displayName: string;
    role: Account["role"];
    status: Account["status"];
  };
};

type MembershipPageAggregate = {
  items: MembershipAggregateRow[];
  total: Array<{ totalItems: number }>;
};

type ActivityPageAggregate = {
  items: ActivityRow[];
  total: Array<{ totalItems: number }>;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function requiredTimestamp(value: Date | undefined, entity: string): string {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new Error(`${entity} record is missing a valid timestamp.`);
  }
  return value.toISOString();
}

function makePagination<T>(
  items: T[],
  page: number,
  pageSize: number,
  totalItems: number
): PaginatedResponse<T> {
  const totalPages = Math.ceil(totalItems / pageSize);
  return {
    items,
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalPages > 0
    }
  };
}

function toAdminUser(account: AccountRow): AdminUserRecord {
  return {
    id: account._id.toString(),
    email: account.email,
    fullName: account.displayName,
    role: account.role,
    status: account.status,
    emailVerified:
      account.emailVerifiedAt instanceof Date &&
      Number.isFinite(account.emailVerifiedAt.getTime()) &&
      account.emailVerifiedAt.getTime() <= Date.now(),
    createdAt: requiredTimestamp(account.createdAt, "Account")
  };
}

export async function listAdminUsers(
  query: AdminUserQuery
): Promise<PaginatedResponse<AdminUserRecord>> {
  const filter: FilterQuery<Account> = {};
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ email: search }, { normalizedEmail: search }, { displayName: search }];
  }
  const skip = (query.page - 1) * query.pageSize;
  const [accounts, totalItems] = await Promise.all([
    AccountModel.find(filter)
      .select("_id email displayName role status emailVerifiedAt createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .maxTimeMS(QUERY_TIMEOUT_MS)
      .lean<AccountRow[]>()
      .exec(),
    AccountModel.countDocuments(filter).maxTimeMS(QUERY_TIMEOUT_MS).exec()
  ]);
  return makePagination(
    accounts.map(toAdminUser),
    query.page,
    query.pageSize,
    totalItems
  );
}

export async function getAdminUser(
  accountId: string
): Promise<AdminUserRecord> {
  const account = await AccountModel.findById(accountId)
    .select("_id email displayName role status emailVerifiedAt createdAt")
    .maxTimeMS(QUERY_TIMEOUT_MS)
    .lean<AccountRow>()
    .exec();
  if (!account) {
    throw new HttpError(404, "NOT_FOUND", "Account was not found.");
  }
  return toAdminUser(account);
}

function toAdminCourse(
  course: CourseRow,
  owner: AccountRow,
  institution?: InstitutionRow
): AdminCourseRecord {
  return {
    id: course._id.toString(),
    title: course.title,
    description: course.description,
    learningObjectives: course.learningObjectives,
    category: course.category,
    level: course.level,
    language: course.language,
    learningMode: course.learningMode,
    status: course.status,
    owner: {
      id: owner._id.toString(),
      fullName: owner.displayName,
      email: owner.email
    },
    ...(institution
      ? {
          institution: {
            id: institution._id.toString(),
            displayName: institution.displayName,
            status: institution.status
          }
        }
      : {}),
    createdAt: requiredTimestamp(course.createdAt, "Course"),
    updatedAt: requiredTimestamp(course.updatedAt, "Course"),
    ...(course.submittedAt
      ? { submittedAt: course.submittedAt.toISOString() }
      : {}),
    ...(course.publishedAt
      ? { publishedAt: course.publishedAt.toISOString() }
      : {}),
    ...(course.rejectionReason
      ? { rejectionReason: course.rejectionReason }
      : {})
  };
}

async function mapAdminCourses(
  courses: CourseRow[]
): Promise<AdminCourseRecord[]> {
  const ownerIds = [...new Set(courses.map((course) => course.ownerAccountId.toString()))]
    .map((id) => new MongooseTypes.ObjectId(id));
  const institutionIds = [...new Set(
    courses
      .flatMap((course) => course.institutionId ? [course.institutionId.toString()] : [])
  )].map((id) => new MongooseTypes.ObjectId(id));
  const [accounts, institutions] = await Promise.all([
    ownerIds.length
      ? AccountModel.find({ _id: { $in: ownerIds } })
          .select("_id email displayName")
          .lean<AccountRow[]>()
          .exec()
      : Promise.resolve([] as AccountRow[]),
    institutionIds.length
      ? InstitutionModel.find({ _id: { $in: institutionIds } })
          .select("_id displayName status createdAt")
          .lean<InstitutionRow[]>()
          .exec()
      : Promise.resolve([] as InstitutionRow[])
  ]);
  const accountsById = new Map(
    accounts.map((account) => [account._id.toString(), account])
  );
  const institutionsById = new Map(
    institutions.map((institution) => [institution._id.toString(), institution])
  );

  return courses.map((course) => {
    const owner = accountsById.get(course.ownerAccountId.toString());
    if (!owner) {
      throw new Error("Course references a missing owner account.");
    }
    const institution = course.institutionId
      ? institutionsById.get(course.institutionId.toString())
      : undefined;
    return toAdminCourse(course, owner, institution);
  });
}

function buildCourseFilter(query: AdminCourseQuery): FilterQuery<Course> {
  const filter: FilterQuery<Course> = {};
  if (query.status) filter.status = query.status;
  if (query.learningMode) filter.learningMode = query.learningMode;
  if (query.category) filter.category = new RegExp(`^${escapeRegex(query.category)}$`, "i");
  if (query.level) filter.level = new RegExp(`^${escapeRegex(query.level)}$`, "i");
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [
      { title: search },
      { description: search },
      { category: search },
      { level: search }
    ];
  }
  return filter;
}

export async function listAdminCourses(
  query: AdminCourseQuery
): Promise<PaginatedResponse<AdminCourseRecord>> {
  const filter = buildCourseFilter(query);
  const skip = (query.page - 1) * query.pageSize;
  const sort = query.status === "published"
    ? { publishedAt: -1 as const, _id: -1 as const }
    : query.status === "submitted" || query.status === "under_review"
      ? { submittedAt: 1 as const, _id: 1 as const }
      : { updatedAt: -1 as const, _id: -1 as const };
  const [courses, totalItems] = await Promise.all([
    CourseModel.find(filter)
      .select(
        "_id ownerAccountId institutionId title description learningObjectives category level language learningMode status submittedAt publishedAt rejectionReason createdAt updatedAt"
      )
      .sort(sort)
      .skip(skip)
      .limit(query.pageSize)
      .maxTimeMS(QUERY_TIMEOUT_MS)
      .lean<CourseRow[]>()
      .exec(),
    CourseModel.countDocuments(filter).maxTimeMS(QUERY_TIMEOUT_MS).exec()
  ]);
  return makePagination(
    await mapAdminCourses(courses),
    query.page,
    query.pageSize,
    totalItems
  );
}

export async function getAdminCourse(
  courseId: string
): Promise<AdminCourseDetail> {
  const course = await CourseModel.findById(courseId)
    .select(
      "_id ownerAccountId institutionId title description learningObjectives category level language learningMode status submittedAt publishedAt rejectionReason createdAt updatedAt"
    )
    .maxTimeMS(QUERY_TIMEOUT_MS)
    .lean<CourseRow>()
    .exec();
  if (!course) {
    throw new HttpError(404, "NOT_FOUND", "Course was not found.");
  }

  const [courseRecord, events] = await Promise.all([
    mapAdminCourses([course]),
    listCourseReviewEvents(new MongooseTypes.ObjectId(courseId), { limit: 100 })
  ]);
  const actorIds = [...new Set(events.map((event) => event.actorAccountId.toString()))]
    .map((id) => new MongooseTypes.ObjectId(id));
  const actors = actorIds.length
    ? await AccountModel.find({ _id: { $in: actorIds } })
        .select("_id displayName")
        .lean()
        .exec()
    : [];
  const actorsById = new Map(
    actors.map((actor) => [actor._id.toString(), actor])
  );
  const reviewHistory: AdminCourseReviewEventRecord[] = events.map((event) => {
    const actor = actorsById.get(event.actorAccountId.toString());
    if (!actor) {
      throw new Error("Course review event references a missing actor.");
    }
    return {
      id: event._id.toString(),
      actor: { id: actor._id.toString(), fullName: actor.displayName },
      eventType: event.eventType,
      previousStatus: event.previousStatus,
      newStatus: event.newStatus,
      occurredAt: event.occurredAt.toISOString(),
      ...(event.rejectionReason ? { rejectionReason: event.rejectionReason } : {})
    };
  });
  const record = courseRecord[0];
  if (!record) {
    throw new Error("Course detail conversion returned no record.");
  }
  return { ...record, reviewHistory };
}

function toAdminInstitution(
  institution: InstitutionRow,
  memberCount: number
): AdminInstitutionRecord {
  return {
    id: institution._id.toString(),
    displayName: institution.displayName,
    status: institution.status,
    createdAt: requiredTimestamp(institution.createdAt, "Institution"),
    memberCount
  };
}

export async function listAdminInstitutions(
  query: AdminInstitutionQuery
): Promise<PaginatedResponse<AdminInstitutionRecord>> {
  const filter: FilterQuery<Institution> = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    filter.displayName = new RegExp(escapeRegex(query.search), "i");
  }
  const skip = (query.page - 1) * query.pageSize;
  const [institutions, totalItems] = await Promise.all([
    InstitutionModel.find(filter)
      .select("_id displayName status createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .maxTimeMS(QUERY_TIMEOUT_MS)
      .lean<InstitutionRow[]>()
      .exec(),
    InstitutionModel.countDocuments(filter).maxTimeMS(QUERY_TIMEOUT_MS).exec()
  ]);
  const institutionIds = institutions.map((institution) => institution._id);
  const membershipCounts = institutionIds.length
    ? await InstitutionMembershipModel.aggregate<{
        _id: Types.ObjectId;
        count: number;
      }>([
        { $match: { institutionId: { $in: institutionIds } } },
        { $group: { _id: "$institutionId", count: { $sum: 1 } } }
      ])
        .option({ maxTimeMS: QUERY_TIMEOUT_MS })
        .exec()
    : [];
  const countsByInstitution = new Map(
    membershipCounts.map((entry) => [entry._id.toString(), entry.count])
  );
  return makePagination(
    institutions.map((institution) =>
      toAdminInstitution(
        institution,
        countsByInstitution.get(institution._id.toString()) ?? 0
      )
    ),
    query.page,
    query.pageSize,
    totalItems
  );
}

export async function getAdminInstitution(
  institutionId: string,
  query: AdminInstitutionMembershipQuery = {
    page: 1,
    pageSize: 20
  }
): Promise<AdminInstitutionDetail> {
  const institution = await InstitutionModel.findById(institutionId)
    .select("_id displayName status createdAt")
    .maxTimeMS(QUERY_TIMEOUT_MS)
    .lean<InstitutionRow>()
    .exec();
  if (!institution) {
    throw new HttpError(404, "NOT_FOUND", "Institution was not found.");
  }

  const [memberships, memberCount] = await Promise.all([
    listInstitutionMemberships(new MongooseTypes.ObjectId(institutionId), query),
    InstitutionMembershipModel.countDocuments({ institutionId })
      .maxTimeMS(QUERY_TIMEOUT_MS)
      .exec()
  ]);
  return {
    ...toAdminInstitution(institution, memberCount),
    memberships
  };
}

async function listInstitutionMemberships(
  institutionId: Types.ObjectId,
  query: AdminInstitutionMembershipQuery
): Promise<PaginatedResponse<AdminInstitutionMembershipRecord>> {
  const match = {
    institutionId,
    ...(query.status ? { status: query.status } : {})
  };
  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: AccountModel.collection.name,
        localField: "accountId",
        foreignField: "_id",
        as: "account"
      }
    },
    { $unwind: "$account" }
  ];
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), "i");
    pipeline.push({
      $match: {
        $or: [
          { "account.displayName": search },
          { "account.email": search }
        ]
      }
    });
  }
  pipeline.push({
    $facet: {
      items: [
        { $sort: { createdAt: 1, _id: 1 } },
        { $skip: (query.page - 1) * query.pageSize },
        { $limit: query.pageSize },
        {
          $project: {
            _id: 1,
            status: 1,
            permissions: 1,
            account: {
              _id: "$account._id",
              email: "$account.email",
              displayName: "$account.displayName",
              role: "$account.role",
              status: "$account.status"
            }
          }
        }
      ],
      total: [{ $count: "totalItems" }]
    }
  });
  const [result] = await InstitutionMembershipModel.aggregate<MembershipPageAggregate>(
    pipeline
  )
    .option({ maxTimeMS: QUERY_TIMEOUT_MS })
    .exec();
  const totalItems = result?.total[0]?.totalItems ?? 0;
  const items = (result?.items ?? []).map((membership) => ({
    id: membership._id.toString(),
    account: {
      id: membership.account._id.toString(),
      fullName: membership.account.displayName,
      email: membership.account.email,
      role: membership.account.role,
      status: membership.account.status
    },
    status: membership.status,
    permissions: membership.permissions
  }));
  return makePagination(items, query.page, query.pageSize, totalItems);
}
function activityPipeline(query: AdminActivityQuery): PipelineStage[] {
  const search = query.search
    ? new RegExp(escapeRegex(query.search), "i")
    : undefined;
  const match = {
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(search
      ? {
          $or: [
            { action: search },
            { targetId: search },
            { reason: search },
            { actorLabel: search }
          ]
        }
      : {})
  };
  return [
    {
      $project: {
        actorAccountId: 1,
        actorLabel: 1,
        action: 1,
        targetType: 1,
        targetId: 1,
        occurredAt: 1,
        reason: 1
      }
    },
    { $match: match },
    {
      $unionWith: {
        coll: PlatformAdminProvisioningEventModel.collection.name,
        pipeline: [
          {
            $project: {
              actorAccountId: { $literal: null },
              actorLabel: "$operator",
              action: { $literal: "platform_admin.provisioned" },
              targetType: { $literal: "account" },
              targetId: { $toString: "$targetAccountId" },
              occurredAt: 1,
              reason: 1
            }
          },
          { $match: match }
        ]
      }
    },
    { $sort: { occurredAt: -1, _id: -1 } },
    {
      $facet: {
        items: [
          { $skip: (query.page - 1) * query.pageSize },
          { $limit: query.pageSize }
        ],
        total: [{ $count: "totalItems" }]
      }
    }
  ];
}

export async function listAdminActivity(
  query: AdminActivityQuery
): Promise<PaginatedResponse<AdminActivityRecord>> {
  const [result] = await AdminAuditEventModel.aggregate<ActivityPageAggregate>(
    activityPipeline(query)
  )
    .option({ maxTimeMS: QUERY_TIMEOUT_MS })
    .exec();
  const items = result?.items ?? [];
  const actorIds = [
    ...new Set(
      items
        .flatMap((item) => item.actorAccountId ? [item.actorAccountId.toString()] : [])
    )
  ].map((id) => new MongooseTypes.ObjectId(id));
  const actors = actorIds.length
    ? await AccountModel.find({ _id: { $in: actorIds } })
        .select("_id displayName")
        .lean()
        .exec()
    : [];
  const actorsById = new Map(
    actors.map((actor) => [actor._id.toString(), actor])
  );
  const totalItems = result?.total[0]?.totalItems ?? 0;
  return makePagination(
    items.map((item) => {
      if (!(item.occurredAt instanceof Date)) {
        throw new Error("Audit event is missing its timestamp.");
      }
      const actor = item.actorAccountId
        ? actorsById.get(item.actorAccountId.toString())
        : undefined;
      return {
        id: item._id.toString(),
        ...(actor
          ? {
              actor: {
                id: actor._id.toString(),
                fullName: actor.displayName
              }
            }
          : {}),
        ...(item.actorLabel ? { actorLabel: item.actorLabel } : {}),
        action: item.action,
        targetType: item.targetType,
        targetId: item.targetId,
        occurredAt: item.occurredAt.toISOString(),
        ...(item.reason ? { reason: item.reason } : {})
      };
    }),
    query.page,
    query.pageSize,
    totalItems
  );
}

export async function getAdminSettings(): Promise<AdminSettingsRecord> {
  const settings = await PlatformSettingsModel.findOne({ key: "global" })
    .select("categories learningLevels updatedAt")
    .maxTimeMS(QUERY_TIMEOUT_MS)
    .lean()
    .exec();
  return {
    categories: settings?.categories ?? [],
    learningLevels: settings?.learningLevels ?? [],
    updatedAt:
      settings?.updatedAt instanceof Date
        ? settings.updatedAt.toISOString()
        : null
  };
}

export async function getAdminDashboard(
  transactionSupportAvailable = false
): Promise<AdminDashboardData> {
  const [
    totalLearners,
    activeLearners,
    suspendedLearners,
    approvedInstructors,
    activeInstructors,
    suspendedInstructors,
    pendingInstructorApplications,
    approvedInstitutions,
    pendingInstitutionApplications,
    totalCourses,
    publishedCourses,
    pendingCourseReviews,
    registrations,
    recentApplications,
    pendingApplications,
    publishedCoursePage,
    pendingSubmittedCourses,
    pendingReviewCourses,
    recentActions,
    totalEnrollments,
    administratorsWithoutMfa
  ] = await Promise.all([
    AccountModel.countDocuments({ role: "learner" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    AccountModel.countDocuments({ role: "learner", status: "active" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    AccountModel.countDocuments({ role: "learner", status: "suspended" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    AccountModel.countDocuments({ role: "instructor" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    AccountModel.countDocuments({ role: "instructor", status: "active" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    AccountModel.countDocuments({ role: "instructor", status: "suspended" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    ApplicationModel.countDocuments({ kind: "instructor", status: "pending_review" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    InstitutionModel.countDocuments({ status: "approved" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    ApplicationModel.countDocuments({ kind: "institution", status: "pending_review" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    CourseModel.countDocuments({}).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    CourseModel.countDocuments({ status: "published" }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    CourseModel.countDocuments({ status: { $in: ["submitted", "under_review"] } }).maxTimeMS(QUERY_TIMEOUT_MS).exec(),
    listAdminUsers({ page: 1, pageSize: 5 }),
    listAdminApplications({ page: 1, pageSize: 5 }),
    listAdminApplications({ status: "pending_review", page: 1, pageSize: 5 }),
    listAdminCourses({ status: "published", page: 1, pageSize: 5 }),
    listPendingCourses(["submitted"], 5),
    listPendingCourses(["under_review"], 5),
    listAdminActivity({ page: 1, pageSize: 5 }),
    EnrollmentModel.countDocuments({})
      .maxTimeMS(QUERY_TIMEOUT_MS)
      .exec(),
    AccountModel.countDocuments({
      role: "platform_admin",
      platformAdminMfaEnabled: { $ne: true }
    })
      .maxTimeMS(QUERY_TIMEOUT_MS)
      .exec()
  ]);
  const pendingCourses = [...pendingSubmittedCourses, ...pendingReviewCourses]
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, 5);
  const metrics: AdminDashboardMetrics = {
    totalLearners,
    activeLearners,
    suspendedLearners,
    approvedInstructors,
    activeInstructors,
    suspendedInstructors,
    pendingInstructorApplications,
    approvedInstitutions,
    pendingInstitutionApplications,
    totalCourses,
    publishedCourses,
    pendingCourseReviews,
    totalEnrollments
  };

  return {
    metrics,
    recentRegistrations: registrations.items,
    recentApplications: recentApplications.items,
    recentAdministrativeActions: recentActions.items,
    recentlyPublishedCourses: publishedCoursePage.items,
    pendingApplications: pendingApplications.items,
    pendingCourses,
    alerts: [
      ...(administratorsWithoutMfa > 0
        ? [{
            code: "admin_mfa_missing",
            severity: "warning" as const,
            message: "One or more Platform Admin accounts do not have multi-factor authentication enabled."
          }]
        : []),
      ...(!transactionSupportAvailable
        ? [{
            code: "transactions_unavailable",
            severity: "warning" as const,
            message: "Administrative changes are disabled because MongoDB transaction support has not been verified."
          }]
        : [])
    ],
    enrollmentTrackingAvailable: true,
    transactionSupportAvailable
  };
}

async function listPendingCourses(
  statuses: Course["status"][],
  pageSize: number
): Promise<AdminCourseRecord[]> {
  const courses = await CourseModel.find({ status: { $in: statuses } })
    .select(
      "_id ownerAccountId institutionId title description learningObjectives category level language learningMode status submittedAt publishedAt rejectionReason createdAt updatedAt"
    )
    .sort({ submittedAt: 1, _id: 1 })
    .limit(pageSize)
    .maxTimeMS(QUERY_TIMEOUT_MS)
    .lean<CourseRow[]>()
    .exec();
  return mapAdminCourses(courses);
}
