import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/audit-log-service", () => ({ logAuditEvent: vi.fn(), actorFromUser: () => ({}) }));

type Row = Record<string, any>;
let decisions: Row[] = [];
let achievements: Row[] = [];

vi.mock("@/models/AchievementReviewDecision", () => ({
  default: {
    find: vi.fn((f: Row) => {
      let out = decisions.filter((d) =>
        f.outcome?.$ne ? d.outcome !== f.outcome.$ne : f.outcome ? d.outcome === f.outcome : true
      );
      if (f.voidsDecisionId?.$in) out = out.filter((d) => f.voidsDecisionId.$in.includes(d.voidsDecisionId));
      const c: any = { sort: () => c, limit: () => c, select: () => c, lean: async () => out };
      return c;
    }),
  },
}));
vi.mock("@/models/Achievement", () => ({
  default: {
    find: vi.fn((f: Row) => {
      const ids = f._id.$in.map(String);
      const out = achievements.filter((a) => ids.includes(String(a._id)));
      const c: any = { select: () => c, lean: async () => out };
      return c;
    }),
  },
}));

const T = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));

beforeEach(() => {
  decisions = [];
  achievements = [];
});

describe("findOrphanReviewDecisions", () => {
  it("flags a decision whose status change was never saved and was never voided", async () => {
    const { findOrphanReviewDecisions } = await import("@/lib/achievement-review-decisions");
    achievements = [{ _id: "a1", status: "pending_review", updatedAt: T(0) }];
    decisions = [{ _id: "d1", achievementId: "a1", decision: "approve", newStatus: "approved", previousStatus: "pending_review", createdAt: T(5) }];
    const res = await findOrphanReviewDecisions();
    expect(res.map((r) => r.decisionId)).toEqual(["d1"]);
    expect(res[0]).toMatchObject({ intendedStatus: "approved", achievementId: "a1" });
  });

  it("does not flag applied, voided, or later-modified decisions", async () => {
    const { findOrphanReviewDecisions } = await import("@/lib/achievement-review-decisions");
    achievements = [
      { _id: "applied", status: "approved", updatedAt: T(6) },
      { _id: "voided", status: "pending_review", updatedAt: T(0) },
      { _id: "later", status: "needs_revision", updatedAt: T(50) },
    ];
    decisions = [
      { _id: "d1", achievementId: "applied", decision: "approve", newStatus: "approved", createdAt: T(5) },
      { _id: "d2", achievementId: "voided", decision: "approve", newStatus: "approved", createdAt: T(5) },
      { _id: "v2", achievementId: "voided", decision: "approve", outcome: "not_applied", voidsDecisionId: "d2", createdAt: T(6) },
      { _id: "d3", achievementId: "later", decision: "approve", newStatus: "approved", createdAt: T(5) },
    ];
    expect(await findOrphanReviewDecisions()).toEqual([]);
  });
});
