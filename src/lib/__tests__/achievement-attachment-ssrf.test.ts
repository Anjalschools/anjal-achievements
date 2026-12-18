import { createServer } from "http";
import type { AddressInfo } from "net";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const userId = "507f1f77bcf86cd799439012";
const create = vi.fn(async (data: any) => ({ ...data, _id: "507f1f77bcf86cd799439011", get: () => "", save: async () => undefined }));
const send = vi.fn(async (_cmd: any) => {
  const { Readable } = await import("stream");
  return { Body: Readable.from(["secret"]), ContentLength: 6 };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/r2", () => ({ isR2Configured: () => true, getR2BucketName: () => "b", getR2Client: () => ({ send }) }));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => ({ _id: userId, fullName: "t" })) }));
vi.mock("@/models/Achievement", () => ({ default: { create } }));
vi.mock("@/lib/achievement-duplicate", async (load) => ({
  ...(await load<object>()),
  hasStudentAchievementDuplicate: vi.fn(async () => false),
}));
vi.mock("@/lib/getScoringConfig", () => ({ getScoringConfig: vi.fn(async () => undefined) }));
vi.mock("@/lib/academic-years/academic-year-integration", () => ({ applyAcademicYearCreateFields: vi.fn() }));
vi.mock("@/lib/achievement-ai-review", () => ({ runAchievementAiReview: vi.fn(async () => ({})), applyAiReviewToDoc: vi.fn() }));
vi.mock("@/lib/achievement-attachment-ai-review-runner", () => ({ scheduleAchievementAttachmentAiReviewAfterMutation: vi.fn() }));
vi.mock("@/lib/reviewer-notifications", () => ({ notifyReviewersAchievementSubmittedForReview: vi.fn() }));
vi.mock("@/lib/home-stats-service", () => ({ queueHomeStatsRefresh: vi.fn() }));

const post = async (extra: Record<string, unknown>) => {
  const { POST } = await import("@/app/api/achievements/route");
  const body = {
    achievementType: "competition",
    reviewDomain: "cultural",
    achievementName: "math_kangaroo",
    achievementLevel: "school",
    participationType: "individual",
    resultType: "participation",
    achievementYear: 2025,
    ...extra,
  };
  return POST(new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body) }));
};

const BACKUP_KEY = "backups/db.json.gz";

beforeEach(() => {
  vi.stubEnv("R2_PUBLIC_BASE_URL", "https://files.example.test");
  create.mockClear();
  send.mockClear();
});

describe("student requests cannot plant a fetch target or a foreign object", () => {
  it.each([
    ["a metadata address", { attachments: ["http://169.254.169.254/latest/meta-data/"] }],
    ["a foreign bucket key", { attachments: [{ url: "https://files.example.test/x.pdf", key: BACKUP_KEY }] }],
    ["an internal cover image", { image: "http://127.0.0.1:27017/" }],
  ])("rejects %s", async (_name, extra) => {
    const res = await post(extra);
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("public evidence stream", () => {
  const open = async (a: Record<string, unknown>) => {
    const { openPortfolioEvidenceStream } = await import("@/lib/portfolio/portfolio-evidence-storage");
    return openPortfolioEvidenceStream({ url: "", name: "e", mimeType: "application/pdf", ...a });
  };

  it("does not read bucket objects outside achievement uploads", async () => {
    await expect(open({ key: BACKUP_KEY })).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("does not reach a server on a private address", async () => {
    let hits = 0;
    const server = createServer((_q, r) => { hits += 1; r.end("internal"); });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    await expect(open({ url })).rejects.toThrow();
    server.close();
    expect(hits).toBe(0);
  });
});

describe("own uploads and stored files", () => {
  const own = (folder: string, owner = userId) => `achievements/${folder}/u-${owner}/2026/12/${"a".repeat(32)}.pdf`;
  const url = (key: string) => `https://files.example.test/${key}`;
  const accept = async (items: any[], stored: unknown = []) => {
    const { acceptStudentAttachments } = await import("@/lib/achievement-upload-policy");
    return acceptStudentAttachments(items, stored, userId);
  };

  it("accepts the student's own upload and derives the key and a safe type", async () => {
    const key = own("attachments");
    expect(await accept([{ url: url(key), name: "c", mimeType: "text/html" }])).toEqual([
      { url: url(key), key, name: "c", mimeType: "application/octet-stream", provider: "r2" },
    ]);
  });

  it.each([
    ["another student's upload", { url: url(own("attachments", "507f1f77bcf86cd799439099")) }],
    ["a key that differs from the url", { url: url(own("attachments")), key: own("images") }],
    ["a look-alike host", { url: `https://files.example.test.evil.test/${own("attachments")}` }],
    ["a new data URL", { url: "data:text/html;base64,PGI+" }],
    ["a new external link", { url: "https://res.cloudinary.com/x/a.pdf" }],
  ])("rejects %s", async (_name, item) => {
    expect(await accept([{ name: "c", mimeType: "application/pdf", ...item }])).toBeNull();
  });

  it("keeps legacy entries already on the record", async () => {
    const legacy = [
      "https://res.cloudinary.com/x/image/upload/a.jpg",
      "data:application/pdf;base64,JVBERg==",
      url("achievements/attachments/2025/01/old.pdf"),
    ];
    const items = legacy.map((u) => ({ url: u, name: "c", mimeType: "application/pdf" }));
    expect(await accept(items, legacy)).toEqual(items);
  });

  it("stores an accepted upload through POST", async () => {
    const res = await post({
      attachments: [{ url: url(own("attachments")), key: own("attachments"), name: "c.pdf", mimeType: "application/pdf" }],
      image: url(own("images")),
    });
    expect(res.status).toBe(201);
  });
});
