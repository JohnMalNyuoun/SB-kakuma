import type {
  AdminActivityRecord,
  AdminApplicationDetail,
  AdminApplicationListRecord,
  AdminApplicationQuery,
  AdminApplicationPage,
  ApplicationStatusRecord
} from "@skillbridge/shared";
import type { PipelineStage, Types } from "mongoose";
import { HttpError } from "../../../middleware/errors.js";
import { AccountModel } from "../../identity/models/account.model.js";
import { AdminAuditEventModel } from "../models/admin-audit-event.model.js";
import {
  ApplicationModel,
  type Application
} from "../../applications/models/application.model.js";

interface ApplicationAggregateRow {
  _id: Types.ObjectId;
  kind: AdminApplicationListRecord["kind"];
  status: AdminApplicationListRecord["status"];
  professionalSummary?: string;
  expertise?: string[];
  qualifications?: string;
  legalName?: string;
  website?: string;
  location?: string;
  registrationIdentifier?: string;
  rejectionReason?: string;
  createdAt: Date;
  decidedAt?: Date;
  applicant: {
    _id: Types.ObjectId;
    email: string;
    displayName: string;
  };
  reviewer?: {
    _id: Types.ObjectId;
    displayName: string;
  } | null;
}

interface ApplicationPageAggregate {
  items: ApplicationAggregateRow[];
  total: Array<{ totalItems: number }>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toApplicationRecord(
  application: ApplicationAggregateRow
): AdminApplicationListRecord {
  return {
    id: application._id.toString(),
    kind: application.kind,
    status: application.status,
    ...(application.professionalSummary
      ? { professionalSummary: application.professionalSummary }
      : {}),
    ...(application.expertise ? { expertise: application.expertise } : {}),
    ...(application.qualifications
      ? { qualifications: application.qualifications }
      : {}),
    ...(application.legalName ? { legalName: application.legalName } : {}),
    ...(application.website ? { website: application.website } : {}),
    ...(application.location ? { location: application.location } : {}),
    ...(application.registrationIdentifier
      ? { registrationIdentifier: application.registrationIdentifier }
      : {}),
    ...(application.rejectionReason
      ? { rejectionReason: application.rejectionReason }
      : {}),
    createdAt: application.createdAt.toISOString(),
    ...(application.decidedAt
      ? { decidedAt: application.decidedAt.toISOString() }
      : {}),
    applicant: {
      id: application.applicant._id.toString(),
      email: application.applicant.email,
      fullName: application.applicant.displayName
    },
    ...(application.reviewer
      ? {
          reviewer: {
            id: application.reviewer._id.toString(),
            fullName: application.reviewer.displayName
          }
        }
      : {})
  };
}

function applicationListPipeline(
  query: AdminApplicationQuery
): PipelineStage[] {
  const search = query.search
    ? new RegExp(escapeRegex(query.search), "i")
    : undefined;
  const pipeline: PipelineStage[] = [
    {
      $match: {
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.status ? { status: query.status } : {})
      }
    },
    {
      $lookup: {
        from: AccountModel.collection.name,
        localField: "applicantAccountId",
        foreignField: "_id",
        as: "applicant"
      }
    },
    { $unwind: "$applicant" }
  ];

  if (search) {
    pipeline.push({
      $match: {
        $or: [
          { "applicant.displayName": search },
          { "applicant.email": search },
          { professionalSummary: search },
          { qualifications: search },
          { legalName: search },
          { location: search },
          { registrationIdentifier: search }
        ]
      }
    });
  }

  pipeline.push(
    {
      $lookup: {
        from: AccountModel.collection.name,
        localField: "reviewedBy",
        foreignField: "_id",
        as: "reviewer"
      }
    },
    {
      $unwind: {
        path: "$reviewer",
        preserveNullAndEmptyArrays: true
      }
    },
    {
      $facet: {
        items: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: (query.page - 1) * query.pageSize },
          { $limit: query.pageSize },
          {
            $project: {
              _id: 1,
              kind: 1,
              status: 1,
              professionalSummary: 1,
              expertise: 1,
              qualifications: 1,
              legalName: 1,
              website: 1,
              location: 1,
              registrationIdentifier: 1,
              rejectionReason: 1,
              createdAt: 1,
              decidedAt: 1,
              applicant: {
                _id: "$applicant._id",
                email: "$applicant.email",
                displayName: "$applicant.displayName"
              },
              reviewer: {
                _id: "$reviewer._id",
                displayName: "$reviewer.displayName"
              }
            }
          }
        ],
        total: [{ $count: "totalItems" }]
      }
    }
  );
  return pipeline;
}

export async function listAdminApplications(
  query: AdminApplicationQuery
): Promise<AdminApplicationPage> {
  const [result] = await ApplicationModel.aggregate<ApplicationPageAggregate>(
    applicationListPipeline(query)
  )
    .option({ maxTimeMS: 3000 })
    .exec();
  const totalItems = result?.total[0]?.totalItems ?? 0;
  const totalPages = Math.ceil(totalItems / query.pageSize);

  return {
    items: (result?.items ?? []).map(toApplicationRecord),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && totalPages > 0
    }
  };
}

export async function getAdminApplication(
  applicationId: string
): Promise<AdminApplicationDetail> {
  const application = await ApplicationModel.findById(applicationId)
    .maxTimeMS(3000)
    .lean()
    .exec();
  if (!application) {
    throw new HttpError(404, "NOT_FOUND", "Application was not found.");
  }

  const history = await AdminAuditEventModel.find({
    targetType: "application",
    targetId: applicationId
  })
    .select("_id actorAccountId actorLabel action targetType targetId occurredAt reason")
    .sort({ occurredAt: 1, _id: 1 })
    .limit(100)
    .maxTimeMS(3000)
    .lean()
    .exec();
  const accountIds = [
    application.applicantAccountId,
    ...(application.reviewedBy ? [application.reviewedBy] : []),
    ...history.flatMap((event) =>
      event.actorAccountId ? [event.actorAccountId] : []
    )
  ];
  const accounts = await AccountModel.find({ _id: { $in: accountIds } })
    .select("_id email displayName")
    .maxTimeMS(3000)
    .lean()
    .exec();
  const accountsById = new Map(
    accounts.map((account) => [account._id.toString(), account])
  );
  const applicant = accountsById.get(application.applicantAccountId.toString());
  if (!applicant || !(application.createdAt instanceof Date)) {
    throw new Error("Application details are incomplete.");
  }

  const record: ApplicationAggregateRow = {
    ...(application as Application),
    _id: application._id,
    createdAt: application.createdAt,
    applicant: {
      _id: applicant._id,
      email: applicant.email,
      displayName: applicant.displayName
    },
    ...(application.reviewedBy
      ? {
          reviewer:
            accountsById.get(application.reviewedBy.toString()) ?? null
        }
      : {})
  };
  const activity: AdminActivityRecord[] = history.map((event) => {
    if (!(event.occurredAt instanceof Date)) {
      throw new Error("Application review history is missing its timestamp.");
    }
    const actor = event.actorAccountId
      ? accountsById.get(event.actorAccountId.toString())
      : undefined;
    return {
      id: event._id.toString(),
      ...(actor
        ? {
            actor: {
              id: actor._id.toString(),
              fullName: actor.displayName
            }
          }
        : {}),
      ...(event.actorLabel ? { actorLabel: event.actorLabel } : {}),
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId,
      occurredAt: event.occurredAt.toISOString(),
      ...(event.reason ? { reason: event.reason } : {})
    };
  });
  return { ...toApplicationRecord(record), reviewHistory: activity };
}

export async function listRecentAdminApplications(
  status: "pending_review" | undefined,
  pageSize: number
): Promise<AdminApplicationListRecord[]> {
  const page = await listAdminApplications({
    ...(status ? { status } : {}),
    page: 1,
    pageSize
  });
  return page.items;
}

export function toApplicationStatusRecord(
  record: AdminApplicationListRecord
): ApplicationStatusRecord {
  return {
    id: record.id,
    kind: record.kind,
    status: record.status,
    ...(record.professionalSummary
      ? { professionalSummary: record.professionalSummary }
      : {}),
    ...(record.expertise ? { expertise: record.expertise } : {}),
    ...(record.qualifications ? { qualifications: record.qualifications } : {}),
    ...(record.legalName ? { legalName: record.legalName } : {}),
    ...(record.website ? { website: record.website } : {}),
    ...(record.location ? { location: record.location } : {}),
    ...(record.registrationIdentifier
      ? { registrationIdentifier: record.registrationIdentifier }
      : {}),
    ...(record.rejectionReason
      ? { rejectionReason: record.rejectionReason }
      : {}),
    createdAt: record.createdAt,
    ...(record.decidedAt ? { decidedAt: record.decidedAt } : {})
  };
}
