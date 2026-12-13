import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const userId = "507f1f77bcf86cd799439012";
const achievementId = "507f1f77bcf86cd799439011";
const HIDDEN = "https://cdn.example.com/hidden.pdf";
let stored: Record<string, unknown>;
const findByIdAndUpdate = vi.fn(async (_id: string, update: any) => ({ _id: achievementId, ...stored, ...update.$set }));

vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => ({ _id: userId, fullName: "t" })) }));
vi.mock("@/models/Achievement", () => ({
  default: {
    findOne: vi.fn(async () => ({ ...stored, toObject: () => structuredClone(stored) })),
    findByIdAndUpdate,
    // duplicate lookup: no other records
    find: vi.fn(() => {
      const chain: any = { select: () => chain, sort: () => chain, limit: () => chain, lean: async () => [] };
      return chain;
    }),
  },
}));
vi.mock("@/lib/achievement-duplicate-check", async (load) => ({
  ...(await load<object>()),
  hasStudentAchievementDuplicate: vi.fn(async () => false),
}));
vi.mock("@/lib/getScoringConfig", () => ({ getScoringConfig: vi.fn(async () => undefined) }));
vi.mock("@/lib/achievement-attachment-ai-review-runner", () => ({ scheduleAchievementAttachmentAiReviewAfterMutation: vi.fn() }));
vi.mock("@/lib/reviewer-notifications", () => ({ notifyReviewersAchievementUpdatedForReview: vi.fn() }));
vi.mock("@/lib/audit-log-service", () => ({ actorFromUser: vi.fn(), logAuditEvent: vi.fn() }));
vi.mock("@/lib/home-stats-service", () => ({ queueHomeStatsRefresh: vi.fn() }));

const put = async (attachments: unknown[]) => {
  const { PUT } = await import("@/app/api/achievements/[id]/route");
  const req = new NextRequest("http://localhost/api", { method: "PUT", body: JSON.stringify({ attachments }) });
  const res = await PUT(req, { params: { id: achievementId } });
  expect(res.status).toBe(200);
  return (findByIdAndUpdate.mock.calls[0][1] as any).$set.attachments;
};

describe("student edit route keeps admin evidence decisions", () => {
  beforeEach(() => {
    findByIdAndUpdate.mockClear();
    stored = {
      userId,
      status: "needs_revision",
      achievementType: "competition",
      achievementName: "math_kangaroo",
      achievementLevel: "school",
      participationType: "individual",
      resultType: "participation",
      achievementYear: 2025,
      attachments: [{ url: HIDDEN, name: "h.pdf", mimeType: "application/pdf", approved: false, showInPublicPortfolio: false }],
    };
  });

  it.each([
    ["plain URLs", [HIDDEN]],
    ["objects asking to publish", [{ url: HIDDEN, approved: true, showInPublicPortfolio: true }]],
  ])("when the client sends %s", async (_name, body) => {
    expect((await put(body))[0]).toMatchObject({ approved: false, showInPublicPortfolio: false });
  });
});
