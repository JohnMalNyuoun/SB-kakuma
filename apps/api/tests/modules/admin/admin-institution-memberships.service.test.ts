import { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAdminInstitution } from "../../../src/modules/admin/services/admin-query.service.js";
import { InstitutionModel } from "../../../src/modules/institutions/models/institution.model.js";
import { InstitutionMembershipModel } from "../../../src/modules/membership/models/institution-membership.model.js";

class QueryStub<T> {
  constructor(private readonly value: T) {}

  select(): this { return this; }
  maxTimeMS(): this { return this; }
  lean(): this { return this; }
  option(): this { return this; }
  exec(): Promise<T> { return Promise.resolve(this.value); }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getAdminInstitution membership pagination", () => {
  it("returns filtered membership pages and an accurate unfiltered institution count", async () => {
    const institutionId = new Types.ObjectId();
    const membershipId = new Types.ObjectId();
    const accountId = new Types.ObjectId();
    vi.spyOn(InstitutionModel, "findById").mockReturnValue(
      new QueryStub({
        _id: institutionId,
        displayName: "Example institution",
        status: "approved",
        createdAt: new Date("2026-01-01T00:00:00.000Z")
      }) as never
    );
    const aggregate = vi.spyOn(InstitutionMembershipModel, "aggregate")
      .mockReturnValue(
        new QueryStub([{
          items: [{
            _id: membershipId,
            status: "active",
            permissions: ["course.teach"],
            account: {
              _id: accountId,
              email: "instructor@example.org",
              displayName: "Example Instructor",
              role: "instructor",
              status: "active"
            }
          }],
          total: [{ totalItems: 45 }]
        }]) as never
      );
    vi.spyOn(InstitutionMembershipModel, "countDocuments").mockReturnValue(
      new QueryStub(100) as never
    );

    const result = await getAdminInstitution(institutionId.toString(), {
      status: "active",
      search: "instructor",
      page: 2,
      pageSize: 20
    });

    expect(result.memberCount).toBe(100);
    expect(result.memberships.items).toEqual([
      {
        id: membershipId.toString(),
        account: {
          id: accountId.toString(),
          fullName: "Example Instructor",
          email: "instructor@example.org",
          role: "instructor",
          status: "active"
        },
        status: "active",
        permissions: ["course.teach"]
      }
    ]);
    expect(result.memberships.pagination).toMatchObject({
      page: 2,
      pageSize: 20,
      totalItems: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true
    });
    const pipeline = aggregate.mock.calls[0]?.[0] as unknown[];
    expect(pipeline[0]).toEqual({
      $match: { institutionId, status: "active" }
    });
    expect(JSON.stringify(pipeline)).toContain('"$skip":20');
    expect(JSON.stringify(pipeline)).toContain('"$limit":20');
    expect(JSON.stringify(pipeline)).toContain('"account.displayName"');
  });
});
