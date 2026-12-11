import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";

const PHOTO = "data:image/jpeg;base64,/9j/ALUMNISECRET";
const calls: { filter: any; projection?: any; select?: string }[] = [];

const row = (over: Record<string, unknown> = {}) => ({
  _id: { toString: () => "507f1f77bcf86cd799439011" },
  fullName: "Alumni One",
  profilePhoto: PHOTO,
  alumniProfile: { universityName: "U", currentCompany: "C", currentPosition: "P", major: "M", isFeaturedAlumni: true },
  ...over,
});

vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/alumni/public-community-session-guard", () => ({ blockIneligibleStudentOnPublicCommunityApi: async () => null }));
vi.mock("@/lib/alumni/alumni-public-cache", () => ({ getFeaturedAlumniCached: () => null, setFeaturedAlumniCached: () => undefined }));
vi.mock("@/models/User", () => {
  const chain = (rec: any) => {
    const c: any = {
      select: (s: string) => { rec.select = s; return c; },
      sort: () => c,
      limit: () => c,
      lean: async () => [row()],
    };
    return c;
  };
  return {
    default: {
      find: (filter: any, projection?: any) => {
        const rec = { filter, projection } as any;
        calls.push(rec);
        return chain(rec);
      },
    },
  };
});

const get = (url: string) => new NextRequest(`http://localhost${url}`);

describe("public alumni lists: no profile photo, respect publicProfile", () => {
  beforeEach(() => { calls.length = 0; });

  it("cohorts", async () => {
    const { GET } = await import("../alumni-cohorts/[year]/route");
    const res = await GET(get("/api/public/alumni-cohorts/2024"), { params: Promise.resolve({ year: "2024" }) });
    const text = await res.text();
    expect(text).not.toContain("ALUMNISECRET");
    expect(JSON.parse(text).items[0].profilePhoto).toBeNull();
    expect(calls[0].filter["alumniProfile.privacySettings.publicProfile"]).toEqual({ $ne: false });
    expect(calls[0].select).not.toContain("profilePhoto");
    expect(JSON.parse(text).items[0].fullName).toBe("Alumni One");
  });

  it("featured-alumni", async () => {
    const { GET } = await import("../featured-alumni/route");
    const text = await (await GET()).text();
    expect(text).not.toContain("ALUMNISECRET");
    const item = JSON.parse(text).items[0];
    expect(item.avatar).toBeNull();
    expect(item.fullName).toBe("Alumni One");
    expect(calls[0].filter["alumniProfile.privacySettings.publicProfile"]).toEqual({ $ne: false });
    expect(calls[0].filter["alumniProfile.isFeaturedAlumni"]).toBe(true);
    expect(calls[0].projection.profilePhoto).toBeUndefined();
  });

  it("elite", async () => {
    const { GET } = await import("../alumni/elite/route");
    const text = await (await GET(get("/api/public/alumni/elite"))).text();
    expect(text).not.toContain("ALUMNISECRET");
    expect(JSON.parse(text).items[0].profilePhoto).toBeNull();
    expect(calls[0].filter["alumniProfile.privacySettings.publicProfile"]).toEqual({ $ne: false });
    expect(calls[0].filter.$or).toBeTruthy();
    expect(calls[0].select).not.toContain("profilePhoto");
  });
});

describe("static guards (alumni profile + portfolio)", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  it("alumni-profile output goes through the photo gate and keeps redaction", () => {
    const src = read("src/app/api/public/alumni-profile/[id]/route.ts");
    expect(src).toMatch(/profilePhoto:\s*publicStudentPhoto\(row\)/);
    expect(src).toMatch(/redactAlumniProfileForPublic/);
  });
  it("portfolio never selects or returns the personal photo, but keeps its sharing checks", () => {
    const src = read("src/lib/public-portfolio-service.ts");
    const select = /const USER_PUBLIC_SELECT =\s*"([^"]+)"/.exec(src)?.[1] ?? "";
    expect(select).not.toContain("profilePhoto");
    expect(src).toMatch(/profilePhoto:\s*publicStudentPhoto\(u\)/);
    expect(src).toMatch(/publicPortfolioTokensEqual\(storedToken, token\)/);
    expect(src).toMatch(/publicPortfolioAchievementMatch\(userId\)/);
  });
  it("QR / verification code is untouched by the photo gate", () => {
    for (const f of [
      "src/app/api/certificates/verify/[id]/route.ts",
      "src/lib/certificate-verify-lookup.ts",
      "src/components/certificates/AppreciationCertificate.tsx",
    ]) expect(read(f)).not.toMatch(/public-student-photo/);
  });
});
