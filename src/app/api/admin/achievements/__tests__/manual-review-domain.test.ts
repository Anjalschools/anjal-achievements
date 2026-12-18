import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let currentUser: Record<string, unknown> | null;
const create = vi.fn(async (data: Record<string, unknown>) => ({
  _id: { toString: () => "507f1f77bcf86cd799439011" },
  ...data,
  save: vi.fn(async () => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => currentUser) }));
vi.mock("@/lib/platform-settings-service", () => ({ getPlatformSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/security-log", () => ({ warnSecurityEvent: vi.fn() }));
vi.mock("@/models/Achievement", () => ({ default: { create } }));
vi.mock("@/models/User", () => ({ default: { findOne: vi.fn(() => ({ select: async () => null })) } }));
vi.mock("@/lib/getScoringConfig", () => ({ getScoringConfig: vi.fn(async () => undefined) }));
vi.mock("@/lib/achievement-ai-review", () => ({ runAchievementAiReview: vi.fn(async () => ({})), applyAiReviewToDoc: vi.fn() }));
vi.mock("@/lib/audit-log-service", () => ({ actorFromUser: vi.fn(), logAuditEvent: vi.fn() }));
vi.mock("@/lib/home-stats-service", () => ({ queueHomeStatsRefresh: vi.fn() }));
vi.mock("@/lib/achievement-attachment-ai-review-runner", () => ({ scheduleAchievementAttachmentAiReviewAfterMutation: vi.fn() }));

const body = {
  inputMode: "external",
  snapshotFullNameAr: "طالب تجريبي",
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
  const { POST } = await import("@/app/api/admin/achievements/manual/route");
  return POST(new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify({ ...body, ...extra }) }));
};

beforeEach(() => {
  currentUser = { _id: "507f1f77bcf86cd7994390aa", role: "admin", status: "active", fullName: "Admin" };
  create.mockClear();
});

describe("admin manual add — review domain", () => {
  it("a new manual achievement without a domain is rejected, like the student form", async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/reviewDomain/);
    expect(create).not.toHaveBeenCalled();
  });

  it("stores a valid domain / sub-category", async () => {
    expect((await post({ reviewDomain: "technical" })).status).toBeLessThan(300);
    expect(create.mock.calls[0][0]).toMatchObject({ reviewDomain: "technical" });
    create.mockClear();
    expect((await post({ reviewDomain: "sportsArts", reviewSubcategory: "music_instrument" })).status).toBeLessThan(300);
    expect(create.mock.calls[0][0]).toMatchObject({ reviewDomain: "sportsArts", reviewSubcategory: "music_instrument" });
  });

  it("rejects invalid values with 400 and writes nothing", async () => {
    for (const extra of [{ reviewDomain: "music" }, { reviewDomain: "math", reviewSubcategory: "photography" }]) {
      expect((await post(extra)).status).toBe(400);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it.each(["sportsReviewer", "culturalArabicReviewer", "englishReviewer", "scienceReviewer", "student"])(
    "%s cannot create achievements",
    async (role) => {
      currentUser = { ...currentUser, role };
      expect((await post({ reviewDomain: "math" })).status).toBe(403);
      expect(create).not.toHaveBeenCalled();
    }
  );
});
