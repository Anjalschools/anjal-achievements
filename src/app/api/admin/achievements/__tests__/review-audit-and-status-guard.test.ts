import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { matches } from "@/lib/testing/mongo-filter-eval";

vi.mock("server-only", () => ({}));

type Doc = Record<string, unknown>;
const ID = "507f1f77bcf86cd7994390e1";
const store: Record<string, Doc> = {};
let currentUser: Record<string, unknown> | null = null;
let saveError: Error | null = null;
let auditCreateFails = false;
const saves: string[] = [];
const decisionRows: Array<Record<string, unknown>> = [];
const securityLog = vi.fn(async (_i: unknown) => undefined);

vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => currentUser) }));
vi.mock("@/lib/platform-settings-service", () => ({ getPlatformSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/security-log", () => ({ warnSecurityEvent: vi.fn() }));
vi.mock("@/models/Achievement", () => {
  const makeDoc = (src: Doc) => {
    const data: Doc = { ...src };
    return {
      _id: src._id,
      userId: "507f1f77bcf86cd799439099",
      reviewComments: [],
      get: (k: string) => data[k],
      set: (k: string, v: unknown) => void (data[k] = v),
      increment: vi.fn(),
      save: vi.fn(async () => {
        if (saveError) throw saveError;
        Object.assign(src, data);
        saves.push(String(src._id));
      }),
      get status() {
        return data.status;
      },
    };
  };
  return {
    default: {
      countDocuments: vi.fn(async (f: Record<string, unknown>) => Object.values(store).filter((d) => matches(f, d)).length),
      findById: vi.fn((id: string) => {
        const d = store[id];
        const p: any = Promise.resolve(d ? makeDoc(d) : null);
        p.select = () => ({ lean: async () => (d ? { ...d } : null) });
        p.lean = async () => (d ? { ...d } : null);
        return p;
      }),
    },
  };
});
const defaultCreate = async (d: Record<string, unknown>) => {
  if (auditCreateFails && !d.outcome) throw new Error("db down");
  decisionRows.push(d);
  return { ...d, _id: `row${decisionRows.length}` };
};
vi.mock("@/models/AchievementReviewDecision", () => ({ default: { create: vi.fn() } }));
vi.mock("@/lib/audit-log-service", () => ({ logAuditEvent: securityLog, actorFromUser: () => ({}) }));
vi.mock("@/lib/student-notifications", () => ({ achievementDisplayTitle: () => "t", createStudentNotification: vi.fn() }));
vi.mock("@/lib/certificate-issue", () => ({ tryIssueCertificateForAchievementDoc: vi.fn() }));
vi.mock("@/lib/getScoringConfig", () => ({ getScoringConfig: vi.fn(async () => undefined) }));
vi.mock("@/lib/achievement-admin-normalize", () => ({ normalizeAchievementAdminMongooseDoc: vi.fn() }));
vi.mock("@/lib/achievement-approval-core", async (load) => ({
  ...(await load<object>()),
  applyAchievementPlatformApproval: vi.fn((doc: any) => doc.set("status", "approved")),
}));

const user = (role: string) => ({ _id: "507f1f77bcf86cd7994390aa", role, status: "active", fullName: "R" });
const req = (body: unknown) =>
  new NextRequest("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) });
const params = { params: { id: ID } };

const call = async (route: "approve" | "revision" | "reject", extra: Record<string, unknown> = {}) => {
  if (route === "approve") {
    const m = await import("@/app/api/admin/achievements/[id]/approve/route");
    return m.PATCH(req({ ...extra }), params);
  }
  if (route === "revision") {
    const m = await import("@/app/api/admin/achievements/[id]/revision/route");
    return m.PATCH(req({ message: "fix", ...extra }), params);
  }
  const m = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
  return m.PATCH(req({ action: "reject", message: "no", ...extra }), params);
};
const ROUTES = ["approve", "revision", "reject"] as const;

beforeEach(async () => {
  const mod = await import("@/models/AchievementReviewDecision");
  (mod.default.create as any).mockReset();
  (mod.default.create as any).mockImplementation(defaultCreate);
  store[ID] = { _id: ID, status: "pending_review", reviewDomain: "sportsArts", reviewSubcategory: "visual_arts" };
  currentUser = user("sportsReviewer");
  saveError = null;
  auditCreateFails = false;
  saves.length = 0;
  decisionRows.length = 0;
  securityLog.mockClear();
});

describe("mandatory audit write (audit-first, fail closed)", () => {
  for (const route of ROUTES) {
    it(`${route}: audit write failure → 500, status NOT saved, security log written`, async () => {
      auditCreateFails = true;
      const res = await call(route);
      expect(res.status).toBe(500);
      expect(saves).toEqual([]);
      expect(store[ID].status).toBe("pending_review");
      expect(securityLog).toHaveBeenCalledTimes(1);
      expect(securityLog.mock.calls[0][0]).toMatchObject({
        actionType: "review_decision_audit_failure",
        outcome: "failure",
      });
    });

    it(`${route}: success writes exactly one audit row before the save`, async () => {
      const res = await call(route);
      expect(res.status).toBe(200);
      expect(saves).toEqual([ID]);
      expect(decisionRows).toHaveLength(1);
      expect(decisionRows[0].outcome).toBeUndefined();
    });

    it(`${route}: save failure after the audit row → voiding row appended, error surfaced`, async () => {
      saveError = new Error("disk");
      const res = await call(route);
      expect(res.status).toBe(400);
      expect(decisionRows.map((r) => r.outcome ?? "recorded")).toEqual(["recorded", "not_applied"]);
      expect(decisionRows[1].voidsDecisionId).toBe("row1");
    });
  }

  it("a failed voiding write is itself logged, original error still returned", async () => {
    saveError = new Error("disk");
    const mod = await import("@/models/AchievementReviewDecision");
    (mod.default.create as any).mockImplementationOnce(async (d: any) => {
      decisionRows.push(d);
      return { ...d, _id: "row1" };
    });
    // the void write and its single retry both fail
    (mod.default.create as any).mockImplementationOnce(async () => {
      throw new Error("db down");
    });
    (mod.default.create as any).mockImplementationOnce(async () => {
      throw new Error("db down");
    });
    const res = await call("approve");
    expect(res.status).toBe(400);
    expect(securityLog.mock.calls[0][0]).toMatchObject({ metadata: { stage: "compensate" } });
  });
});

describe("supervisor status guard", () => {
  const SUPERVISORS = ["sportsReviewer", "culturalArabicReviewer", "englishReviewer", "scienceReviewer", "technicalReviewer"];
  const domainOf: Record<string, string> = {
    sportsReviewer: "sportsArts",
    culturalArabicReviewer: "cultural",
    englishReviewer: "english",
    scienceReviewer: "science",
    technicalReviewer: "technical",
  };

  for (const role of SUPERVISORS) {
    for (const route of ROUTES) {
      for (const status of ["approved", "rejected"]) {
        it(`${role} cannot ${route} an already ${status} achievement (409, nothing written)`, async () => {
          currentUser = user(role);
          store[ID] = { _id: ID, status, reviewDomain: domainOf[role] };
          const res = await call(route);
          expect(res.status).toBe(409);
          expect(saves).toEqual([]);
          expect(decisionRows).toEqual([]);
          expect(store[ID].status).toBe(status);
        });
      }
    }
  }

  for (const status of ["pending", "pending_review", "needs_revision"]) {
    it(`supervisor may still decide when status is ${status}`, async () => {
      store[ID].status = status;
      for (const route of ROUTES) {
        store[ID].status = status;
        expect((await call(route)).status).toBe(200);
      }
    });
  }

  it("admin behaviour is unchanged: can still act on approved and rejected achievements", async () => {
    currentUser = user("admin");
    for (const status of ["approved", "rejected"]) {
      for (const route of ROUTES) {
        store[ID] = { _id: ID, status, reviewDomain: "sportsArts" };
        expect((await call(route)).status).toBe(200);
      }
    }
  });
});

describe("review page sends expectedStatus", () => {
  it("every approve/revision/reject fetch in the review page includes expectedStatus", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/(app)/admin/achievements/review/page.tsx", "utf8");
    expect((src.match(/expectedStatus/g) || []).length).toBeGreaterThanOrEqual(6);
    for (const marker of ["/admin-workflow`", "/${path}`", "/revision`"]) {
      const at = src.indexOf(marker);
      expect(at, marker).toBeGreaterThan(-1);
      expect(src.slice(at, at + 400)).toContain("expectedStatus");
    }
  });
});

describe("dropVoidedDecisions", () => {
  it("hides a voided decision and its compensating row, keeps the rest", async () => {
    const { dropVoidedDecisions } = await import("@/lib/achievement-review-decisions");
    const rows = [
      { _id: "c", outcome: "not_applied", voidsDecisionId: "b" },
      { _id: "b" },
      { _id: "a" },
    ];
    expect(dropVoidedDecisions(rows).map((r) => r._id)).toEqual(["a"]);
  });
});

describe("partial-failure detection (audit-first design)", () => {
  it("a failed first void write is retried once and succeeds (no orphan)", async () => {
    saveError = new Error("disk");
    const mod = await import("@/models/AchievementReviewDecision");
    let calls = 0;
    (mod.default.create as any).mockImplementation(async (d: any) => {
      calls++;
      if (calls === 2) throw new Error("blip"); // first void attempt fails
      decisionRows.push(d);
      return { ...d, _id: `row${decisionRows.length}` };
    });
    await call("approve");
    expect(decisionRows.map((r) => r.outcome ?? "recorded")).toEqual(["recorded", "not_applied"]);
  });

  it("save fails AND the void write fails twice → orphan row is detectable and logged", async () => {
    saveError = new Error("disk");
    const mod = await import("@/models/AchievementReviewDecision");
    (mod.default.create as any).mockImplementation(async (d: any) => {
      if (d.outcome === "not_applied") throw new Error("db down");
      decisionRows.push(d);
      return { ...d, _id: "orphan1" };
    });
    expect((await call("approve")).status).toBe(400);
    expect(decisionRows).toHaveLength(1);
    expect(securityLog.mock.calls.some((c) => (c[0] as any).metadata?.stage === "compensate")).toBe(true);
    expect(store[ID].status).toBe("pending_review"); // status change never applied
  });
});
