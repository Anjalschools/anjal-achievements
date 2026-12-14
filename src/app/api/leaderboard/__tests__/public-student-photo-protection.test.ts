import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";

const PHOTO = "data:image/jpeg;base64,/9j/SECRETPHOTO";

vi.mock("@/lib/leaderboard-service", () => ({
  parseLeaderboardAchievementTiersParam: () => undefined,
  getLeaderboard: vi.fn(async (f: { limit?: number }) => ({
    items: [
      {
        userId: "u1", rank: 1, totalPoints: 10, achievementsCount: 2,
        fullName: "A", fullNameAr: "أ", fullNameEn: "A", profilePhoto: PHOTO,
        grade: "g5", gender: "male", section: "arabic", email: "leak@example.test", studentId: "S1",
      },
    ],
    page: 1, limit: f.limit, total: 1, totalPages: 1,
  })),
}));
vi.mock("@/lib/hall-of-fame-service", () => ({
  buildHallOfFameStudents: vi.fn(async (q: { pageSize?: number }) => ({ rows: [], pageSize: q.pageSize })),
  buildStudentHallProfile: vi.fn(async () => ({ student: { id: "x", photo: null } })),
}));

const req = (url: string, ip = "10.0.0.1") =>
  new NextRequest(`http://localhost${url}`, { headers: { "x-forwarded-for": ip } });

describe("public student photo gate", () => {
  it("never returns a photo, whatever the user record holds", async () => {
    const { publicStudentPhoto } = await import("@/lib/public-student-photo");
    expect(publicStudentPhoto({ profilePhoto: PHOTO })).toBeNull();
    expect(publicStudentPhoto({ profilePhoto: PHOTO, publicPhotoConsent: true })).toBeNull();
  });
});

describe("GET /api/leaderboard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not leak profilePhoto or extra fields; keeps UI-required shape", async () => {
    const { GET } = await import("../route");
    const res = await GET(req("/api/leaderboard", "10.1.0.1"));
    const text = await res.text();
    expect(text).not.toContain("SECRETPHOTO");
    expect(text).not.toContain("leak@example.test");
    const item = JSON.parse(text).items[0];
    expect(item.profilePhoto).toBeNull();
    expect(Object.keys(item).sort()).toEqual(
      ["achievementsCount","fullName","fullNameAr","fullNameEn","gender","grade","profilePhoto","rank","section","totalPoints","userId"].sort()
    );
  });

  it("caps page size at 24", async () => {
    const { GET } = await import("../route");
    const svc = await import("@/lib/leaderboard-service");
    await GET(req("/api/leaderboard?limit=500", "10.1.0.2"));
    expect((svc.getLeaderboard as any).mock.calls[0][0].limit).toBe(24);
    await GET(req("/api/leaderboard?limit=abc", "10.1.0.2"));
    expect((svc.getLeaderboard as any).mock.calls[1][0].limit).toBe(24);
  });

  it("rate limits per IP at 60/min but not other IPs", async () => {
    const { GET } = await import("../route");
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await GET(req("/api/leaderboard", "10.2.0.9"))).status;
    expect(last).toBe(429);
    expect((await GET(req("/api/leaderboard", "10.2.0.10"))).status).toBe(200);
  });
});

describe("hall-of-fame routes", () => {
  it("caps pageSize at 24", async () => {
    const { GET } = await import("@/app/api/hall-of-fame/route");
    const svc = await import("@/lib/hall-of-fame-service");
    await GET(req("/api/hall-of-fame?pageSize=48", "10.3.0.1"));
    expect((svc.buildHallOfFameStudents as any).mock.calls[0][0].pageSize).toBe(24);
  });
  it("rate limits hall-of-fame and hall-profile", async () => {
    const hof = await import("@/app/api/hall-of-fame/route");
    const prof = await import("@/app/api/students/[id]/hall-profile/route");
    let a = 200, b = 200;
    for (let i = 0; i < 61; i++) a = (await hof.GET(req("/api/hall-of-fame", "10.4.0.1"))).status;
    for (let i = 0; i < 61; i++) b = (await prof.GET(req("/api/students/x/hall-profile", "10.4.0.2"), { params: { id: "x" } })).status;
    expect(a).toBe(429);
    expect(b).toBe(429);
  });
});

describe("Portfolio and QR verification are untouched", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  // training-certificates/[id] is rate limited on purpose; see training-certificate-public.test.ts
  const files = [
    "src/app/api/public/portfolio/evidence/route.ts",
    "src/lib/portfolio/portfolio-evidence-access.ts",
    "src/app/api/certificates/verify/[id]/route.ts",
  ];
  it("do not depend on the photo gate or public-read rate limiter (the portfolio service uses the gate by design; covered in the alumni test)", () => {
    for (const f of files) {
      const src = read(f);
      expect(src).not.toMatch(/public-student-photo|checkPublicReadRateLimit|public-api-limits/);
    }
  });
  it("portfolio keeps its own publish/approval checks", () => {
    const src = read("src/lib/portfolio/portfolio-evidence-access.ts");
    expect(src).toMatch(/publicPortfolioAchievementMatch/);
    expect(src).toMatch(/publicPortfolioTokensEqual/);
  });
});
