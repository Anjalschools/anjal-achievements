import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const userId = "507f1f77bcf86cd799439012";
const achievementId = "507f1f77bcf86cd799439011";

let currentUser: Record<string, unknown> | null;
let stored: Record<string, unknown>;
const create = vi.fn(async (data: Record<string, unknown>) => ({
  _id: { toString: () => achievementId },
  ...data,
  save: vi.fn(async () => undefined),
}));
const findByIdAndUpdate = vi.fn(async (_id: string, update: any) => ({ _id: achievementId, ...stored, ...update.$set }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => currentUser) }));
vi.mock("@/models/Achievement", () => ({
  default: {
    create,
    findOne: vi.fn(async () => ({ ...stored, toObject: () => structuredClone(stored) })),
    findByIdAndUpdate,
    find: vi.fn(() => {
      const c: any = { select: () => c, sort: () => c, limit: () => c, lean: async () => [] };
      return c;
    }),
  },
}));
vi.mock("@/lib/academic-years/academic-year-integration", () => ({ applyAcademicYearCreateFields: vi.fn(async () => undefined) }));
vi.mock("@/lib/achievement-duplicate-check", async (load) => ({
  ...(await load<object>()),
  hasStudentAchievementDuplicate: vi.fn(async () => false),
}));
vi.mock("@/lib/getScoringConfig", () => ({ getScoringConfig: vi.fn(async () => undefined) }));
vi.mock("@/lib/achievement-ai-review", () => ({ runAchievementAiReview: vi.fn(async () => ({})), applyAiReviewToDoc: vi.fn() }));
vi.mock("@/lib/student-notifications", () => ({ achievementDisplayTitle: () => "t", createStudentNotification: vi.fn() }));
vi.mock("@/lib/reviewer-notifications", () => ({
  notifyReviewersAchievementSubmittedForReview: vi.fn(),
  notifyReviewersAchievementUpdatedForReview: vi.fn(),
}));
vi.mock("@/lib/achievement-attachment-ai-review-runner", () => ({ scheduleAchievementAttachmentAiReviewAfterMutation: vi.fn() }));
vi.mock("@/lib/audit-log-service", () => ({ actorFromUser: vi.fn(), logAuditEvent: vi.fn() }));
vi.mock("@/lib/home-stats-service", () => ({ queueHomeStatsRefresh: vi.fn() }));

const basePayload = {
  achievementType: "competition",
  achievementName: "swimming",
  achievementLevel: "school",
  participationType: "individual",
  resultType: "participation",
  achievementYear: 2025,
  achievementDate: "2025-03-01",
  evidenceRequiredMode: "skipped",
};

const post = async (extra: Record<string, unknown>) => {
  const { POST } = await import("@/app/api/achievements/route");
  return POST(new NextRequest("http://localhost/api/achievements", { method: "POST", body: JSON.stringify({ ...basePayload, ...extra }) }));
};
const put = async (extra: Record<string, unknown>) => {
  const { PUT } = await import("@/app/api/achievements/[id]/route");
  return PUT(new NextRequest("http://localhost/api", { method: "PUT", body: JSON.stringify({ evidenceRequiredMode: "skipped", ...extra }) }), { params: { id: achievementId } });
};

beforeEach(() => {
  currentUser = { _id: userId, fullName: "t", role: "student" };
  create.mockClear();
  findByIdAndUpdate.mockClear();
  stored = {
    userId,
    status: "needs_revision",
    achievementType: "competition",
    achievementName: "swimming",
    achievementLevel: "school",
    participationType: "individual",
    resultType: "participation",
    achievementYear: 2025,
    attachments: [],
    evidenceRequiredMode: "skipped",
  };
});

describe("student POST /api/achievements — review domain", () => {
  it("a NEW achievement without reviewDomain is rejected (domain is mandatory on create)", async () => {
    for (const extra of [{}, { reviewDomain: "" }, { reviewDomain: null }, { reviewDomain: "   " }]) {
      const res = await post(extra);
      expect(res.status, JSON.stringify(extra)).toBe(400);
      expect((await res.json()).error).toMatch(/reviewDomain/);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("stores a valid domain and sub-category", async () => {
    const res = await post({ reviewDomain: "sportsArts", reviewSubcategory: "photography" });
    expect(res.status).toBeLessThan(300);
    expect(create.mock.calls[0][0]).toMatchObject({ reviewDomain: "sportsArts", reviewSubcategory: "photography" });
  });

  it.each([
    [{ reviewDomain: "music" }],
    [{ reviewDomain: "math", reviewSubcategory: "photography" }],
    [{ reviewDomain: "sportsArts", reviewSubcategory: "football" }],
    [{ reviewSubcategory: "photography" }],
  ])("rejects %j with 400 and writes nothing", async (extra) => {
    const res = await post(extra);
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("anonymous callers get 401", async () => {
    currentUser = null;
    expect((await post({ reviewDomain: "math" })).status).toBe(401);
  });

  it("owner decisions are enforced by the server: an olympiad is talent even if the student chose science", async () => {
    const res = await post({ achievementType: "olympiad", achievementName: "winter", olympiadField: "physics", reviewDomain: "science" });
    expect(res.status, JSON.stringify(await res.clone().json())).toBeLessThan(300);
    expect(create.mock.calls[0][0]).toMatchObject({ reviewDomain: "talent" });
  });

  it("an explicit decision needs no browser choice at all (olympiad without reviewDomain is accepted as talent)", async () => {
    const res = await post({ achievementType: "olympiad", achievementName: "winter", olympiadField: "physics" });
    expect(res.status, JSON.stringify(await res.clone().json())).toBeLessThan(300);
    expect(create.mock.calls[0][0]).toMatchObject({ reviewDomain: "talent" });
  });

  it("the student's choice is kept when no explicit decision applies (including the new domains)", async () => {
    const res = await post({ reviewDomain: "studentGuidance" });
    expect(res.status).toBeLessThan(300);
    expect(create.mock.calls[0][0]).toMatchObject({ reviewDomain: "studentGuidance" });
  });

  it("two disagreeing decisions: nothing is stored, the achievement stays unclassified (admin only)", async () => {
    const res = await post({ achievementType: "olympiad", achievementName: "winter", achievementCategory: "early_university_admission", reviewDomain: "science" });
    expect(res.status, JSON.stringify(await res.clone().json())).toBeLessThan(300);
    expect(create.mock.calls[0][0]).not.toHaveProperty("reviewDomain");
  });
});

describe("student PUT /api/achievements/[id] — review domain", () => {
  const setOf = () => (findByIdAndUpdate.mock.calls[0][1] as any).$set as Record<string, unknown>;

  it("leaves the stored domain untouched when the client sends none", async () => {
    const r = await put({});
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    expect(setOf()).not.toHaveProperty("reviewDomain");
  });

  it("editing a legacy record that has no domain still works without forcing one", async () => {
    delete stored.reviewDomain;
    const r = await put({});
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    expect(setOf()).not.toHaveProperty("reviewDomain");
  });

  it("editing a legacy record may still add a valid domain; an incompatible sub-category is refused", async () => {
    delete stored.reviewDomain;
    expect((await put({ reviewDomain: "english" })).status).toBe(200);
    expect(setOf()).toMatchObject({ reviewDomain: "english" });
    findByIdAndUpdate.mockClear();
    expect((await put({ reviewDomain: "english", reviewSubcategory: "vocal_performance" })).status).toBe(400);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it("updates to a valid domain (sub-category cleared when not sportsArts)", async () => {
    expect((await put({ reviewDomain: "math" })).status).toBe(200);
    expect(setOf()).toMatchObject({ reviewDomain: "math", reviewSubcategory: null });
  });

  it("rejects invalid values with 400 and writes nothing", async () => {
    for (const extra of [{ reviewDomain: "sports" }, { reviewDomain: "arabic", reviewSubcategory: "music_instrument" }]) {
      findByIdAndUpdate.mockClear();
      expect((await put(extra)).status).toBe(400);
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    }
  });
});
