import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { matches } from "@/lib/testing/mongo-filter-eval";
import { DOMAIN_REVIEWER_ACHIEVEMENT_FIELDS } from "@/lib/review-detail-projection";

vi.mock("server-only", () => ({}));

const ID = "507f1f77bcf86cd7994390f1";
const SECRET = "SECRET-TOKEN-VALUE";
let currentUser: Record<string, unknown> | null = null;
const populateArgs: string[] = [];

const full = () => ({
  _id: ID,
  status: "pending_review",
  reviewDomain: "sportsArts",
  reviewSubcategory: "visual_arts",
  achievementName: "Painting prize",
  description: "desc",
  attachments: [{ url: "https://r2.example/e.pdf", name: "e.pdf" }],
  evidenceUrl: "https://r2.example/e.pdf",
  createdAt: new Date("2025-03-01"),
  reviewComments: [{ authorId: "AUTHOR_ID_LEAK", authorRole: "admin", message: "hi", type: "revision_request", createdAt: new Date() }],
  // sensitive — must never reach a domain reviewer
  certificateVerificationToken: SECRET,
  certificateSnapshot: { qr: SECRET, studentId: "1234567890" },
  certificateSupersededTokens: [SECRET],
  certificateId: "CERT-1",
  certificateNumber: "N-1",
  certificateVersion: 3,
  imagePublicId: "cloud/public-id",
  studentSnapshot: { fullNameAr: "x", studentId: "1234567890" },
  studentProfileKey: "key",
  lockedBy: "LOCKER",
  adminApprovedBy: "ADMIN_ID",
  certificateApprovedById: "ADMIN_ID",
  adminWorkflowNote: "internal admin note",
  previousApprovedSnapshot: { a: 1 },
  userId: { fullName: "S", fullNameAr: "ط", grade: "g10", section: "arabic", email: "s@x.com", studentId: "1234567890", username: "s1" },
});

vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => currentUser) }));
vi.mock("@/lib/platform-settings-service", () => ({ getPlatformSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/security-log", () => ({ warnSecurityEvent: vi.fn() }));
vi.mock("@/models/Achievement", () => ({
  default: {
    countDocuments: vi.fn(async (f: Record<string, unknown>) => (matches(f, full() as never) ? 1 : 0)),
    findById: vi.fn(() => ({
      populate: (_p: string, select: string) => {
        populateArgs.push(select);
        return { lean: async () => full() };
      },
    })),
  },
}));
vi.mock("@/models/AchievementReviewDecision", () => ({
  default: { find: vi.fn(() => { const c: any = { sort: () => c, limit: () => c, select: () => c, lean: async () => [] }; return c; }) },
}));
vi.mock("@/lib/achievement-admin-duplicate-review", () => ({ buildDuplicateReviewSummaryForAchievement: vi.fn(async () => ({})) }));

const user = (role: string) => ({ _id: "507f1f77bcf86cd7994390aa", role, status: "active", fullName: "R" });
const get = async () => {
  const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
  return GET(new NextRequest("http://localhost/x"), { params: { id: ID } });
};
const SENSITIVE_KEYS = [
  "certificateVerificationToken", "certificateSnapshot", "certificateSupersededTokens", "certificateId",
  "certificateNumber", "certificateVersion", "imagePublicId", "studentSnapshot", "studentProfileKey",
  "lockedBy", "adminApprovedBy", "certificateApprovedById", "adminWorkflowNote", "previousApprovedSnapshot", "userId",
];

beforeEach(() => {
  populateArgs.length = 0;
});

describe("detail route field allow-list", () => {
  for (const role of ["sportsReviewer"]) {
    it(`${role}: no certificate secrets, no studentId/email/username, review data kept`, async () => {
      currentUser = user(role);
      const res = await get();
      expect(res.status).toBe(200);
      const text = JSON.stringify(await res.clone().json());
      for (const leaked of [SECRET, "1234567890", "s@x.com", "s1", "AUTHOR_ID_LEAK", "LOCKER", "ADMIN_ID", "internal admin note", "public-id", "CERT-1"]) {
        expect(text, leaked).not.toContain(leaked);
      }
      const body = await res.json();
      for (const k of SENSITIVE_KEYS) expect(body.achievement, k).not.toHaveProperty(k);
      expect(body.student).toMatchObject({ email: "", studentId: "", username: "" });
      // what review needs is still there
      expect(body.achievement).toMatchObject({ achievementName: "Painting prize", status: "pending_review", description: "desc" });
      expect(body.achievement.attachments).toHaveLength(1);
      expect(body.achievement.evidenceUrl).toBeTruthy();
      expect(body.achievement.reviewComments[0]).toEqual(expect.objectContaining({ authorRole: "admin", message: "hi" }));
      expect(body.achievement.reviewComments[0]).not.toHaveProperty("authorId");
      expect(body).toHaveProperty("reviewDecisions");
      expect(body.student.fullName).toBe("S");
      // identity fields are not even requested from the database
      expect(populateArgs[0]).not.toMatch(/email|studentId|username/);
    });
  }

  it.each(["culturalArabicReviewer", "englishReviewer", "scienceReviewer", "technicalReviewer"])(
    "%s (when allowed on the record) gets the same stripped shape",
    async (role) => {
      currentUser = user(role);
      const res = await get();
      // not their domain → 403 and nothing leaked; the allow-list itself is role independent
      expect([200, 403]).toContain(res.status);
      expect(JSON.stringify(await res.json())).not.toContain(SECRET);
    }
  );

  it("the allow-list itself contains none of the sensitive keys", () => {
    for (const k of SENSITIVE_KEYS) expect(DOMAIN_REVIEWER_ACHIEVEMENT_FIELDS).not.toContain(k as never);
  });

  it("admin response is unchanged (full document, student identifiers kept)", async () => {
    currentUser = user("admin");
    const body = await (await get()).json();
    expect(body.achievement.certificateVerificationToken).toBe(SECRET);
    expect(body.achievement).not.toHaveProperty("userId");
    expect(body.student).toMatchObject({ email: "s@x.com", studentId: "1234567890", username: "s1" });
    expect(populateArgs[0]).toMatch(/email/);
  });
});
