import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matches } from "@/lib/testing/mongo-filter-eval";

type Doc = Record<string, unknown> & { _id: string };

const userStore: Array<Record<string, unknown>> = [
  { _id: "u1", role: "student", gender: "male", fullName: "Zed One" },
  { _id: "u2", role: "student", gender: "female", fullName: "Amy Two" },
  { _id: "u3", role: "student", gender: "male", fullName: "Bob Three" },
  { _id: "u4", role: "student", gender: "female", fullName: "Cat Four" },
  { _id: "t1", role: "teacher", gender: "female", fullName: "Teacher" },
];
const base = { status: "pending_review" };
const row = (id: string, extra: Record<string, unknown>): Doc => ({ _id: id, ...base, ...extra }) as Doc;
const store: Record<string, Doc> = Object.fromEntries(
  [
    row("g01", { userId: "u1", reviewDomain: "math", createdAt: new Date("2025-03-01") }),
    row("g02", { userId: "u2", reviewDomain: "math", createdAt: new Date("2025-03-02"), status: "approved" }),
    row("g03", { userId: "u1", reviewDomain: "science", createdAt: new Date("2025-04-03") }),
    row("g04", { userId: "u2", reviewDomain: "science", createdAt: new Date("2025-04-04") }),
    row("g05", { userId: "u3", reviewDomain: "english", createdAt: new Date("2025-05-05") }),
    row("g06", { userId: "u4", reviewDomain: "talent", createdAt: new Date("2025-05-06") }),
    row("g07", { studentSourceType: "external_student", studentSnapshot: { gender: "female" }, reviewDomain: "math", createdAt: new Date("2025-06-07") }),
    row("g08", { studentSourceType: "alumni_student", studentSnapshot: { gender: "male" }, reviewDomain: "math", createdAt: new Date("2025-06-08") }),
    row("g09", { studentSourceType: "external_student", studentSnapshot: {}, reviewDomain: "math", createdAt: new Date("2025-06-09") }),
    row("g10", { userId: "u1", achievementType: "other", createdAt: new Date("2025-07-10") }),
    row("g11", { userId: "u2", reviewDomain: "studentGuidance", createdAt: new Date("2025-07-11") }),
  ].map((d) => [d._id, d])
);

let currentUser: Record<string, unknown> | null = null;
const lastFind = { filter: null as Record<string, unknown> | null, skip: -1, limit: -1 };
const decisionCreate = vi.fn(async (d: unknown) => d);
let saveError: Error | null = null;
const savedDocs: string[] = [];

const makeDoc = (src: Doc) => {
  const data: Record<string, unknown> = { ...src };
  return {
    _id: src._id,
    userId: "507f1f77bcf86cd799439099",
    reviewComments: [],
    get: (k: string) => data[k],
    set: (k: string, v: unknown) => {
      data[k] = v;
    },
    increment: vi.fn(),
    save: vi.fn(async () => {
      if (saveError) throw saveError;
      savedDocs.push(String(src._id));
    }),
    get status() {
      return data.status;
    },
  };
};

const matching = (f: Record<string, unknown>) => Object.values(store).filter((d) => matches(f, d));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => currentUser) }));
vi.mock("@/lib/platform-settings-service", () => ({ getPlatformSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/security-log", () => ({ warnSecurityEvent: vi.fn() }));
vi.mock("@/models/Achievement", () => {
  const find = vi.fn((f: Record<string, unknown>) => {
    lastFind.filter = f;
    const chain: any = {
      sort: () => chain,
      skip: (n: number) => ((lastFind.skip = n), chain),
      limit: (n: number) => ((lastFind.limit = n), chain),
      lean: async () => matching(f).slice(Math.max(lastFind.skip, 0), Math.max(lastFind.skip, 0) + lastFind.limit),
    };
    return chain;
  });
  return {
    default: {
      find,
      populate: vi.fn(async (rows: unknown) => rows),
      countDocuments: vi.fn(async (f: Record<string, unknown>) => matching(f).length),
      findById: vi.fn((id: string) => {
        const doc = store[id];
        const p: any = Promise.resolve(doc ? makeDoc(doc) : null);
        p.populate = () => ({ lean: async () => (doc ? { ...doc, userId: null } : null) });
        return p;
      }),
    },
  };
});
vi.mock("@/models/User", () => {
  const usersMatching = (f: Record<string, unknown>) => userStore.filter((u) => matches(f, u)).map((u) => ({ _id: u._id }));
  return {
    default: {
      find: vi.fn((f: Record<string, unknown>) => {
        const lean = async () => usersMatching(f);
        return { select: () => ({ limit: () => ({ lean }), lean }) };
      }),
    },
  };
});
vi.mock("@/models/AchievementReviewDecision", () => ({
  default: {
    create: decisionCreate,
    find: vi.fn(() => {
      const c: any = { sort: () => c, limit: () => c, skip: () => c, select: () => c, lean: async () => [] };
      return c;
    }),
    distinct: vi.fn(async () => []),
    countDocuments: vi.fn(async () => 0),
  },
}));
vi.mock("@/lib/audit-log-service", () => ({ logAuditEvent: vi.fn(async () => undefined), actorFromUser: () => ({}) }));
vi.mock("@/lib/achievement-admin-duplicate-review", () => ({ buildDuplicateReviewSummaryForAchievement: vi.fn(async () => ({})) }));
vi.mock("@/lib/achievement-admin-duplicate-batch", () => ({ batchYearDuplicateHintsForAchievements: vi.fn(async () => new Map()) }));
vi.mock("@/lib/student-notifications", () => ({ achievementDisplayTitle: () => "t", createStudentNotification: vi.fn() }));
vi.mock("@/lib/certificate-issue", () => ({ tryIssueCertificateForAchievementDoc: vi.fn() }));
vi.mock("@/lib/getScoringConfig", () => ({ getScoringConfig: vi.fn(async () => undefined) }));
vi.mock("@/lib/achievement-admin-normalize", () => ({ normalizeAchievementAdminMongooseDoc: vi.fn() }));
vi.mock("@/lib/achievement-approval-core", async (load) => ({
  ...(await load<object>()),
  applyAchievementPlatformApproval: vi.fn((doc: any) => doc.set("status", "approved")),
}));

const user = (role: string, extra: Record<string, unknown> = {}) => ({
  _id: "507f1f77bcf86cd7994390aa",
  role,
  status: "active",
  fullName: "Reviewer",
  ...extra,
});
const req = (url: string, body?: unknown, method = "GET") =>
  new NextRequest(`http://localhost${url}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const idParams = (id: string) => ({ params: { id } });


const list = async (role: string, qs = "") => {
  currentUser = user(role);
  const { GET } = await import("@/app/api/admin/achievements/route");
  const res = await GET(req(`/api/admin/achievements${qs}`));
  return { res, body: res.status === 200 ? await res.json() : null };
};
const idsOf = (body: { items: { id: string }[] }) => body.items.map((i) => i.id).sort();

describe("review list — gender filter (server side)", () => {
  it("anonymous callers are refused", async () => {
    currentUser = null;
    const { GET } = await import("@/app/api/admin/achievements/route");
    expect((await GET(req("/api/admin/achievements?gender=male"))).status).toBe(401);
  });

  it("admin: male / female / all use the account gender (and the snapshot for external / alumni rows)", async () => {
    expect(idsOf((await list("admin", "?gender=male")).body)).toEqual(["g01", "g03", "g05", "g08", "g10"]);
    expect(idsOf((await list("admin", "?gender=female")).body)).toEqual(["g02", "g04", "g06", "g07", "g11"]);
    const all = await list("admin", "?gender=all");
    expect(all.body.total).toBe(11);
    expect((await list("admin")).body.total).toBe(11);
  });

  it("male + female + rows with no reliable gender = All", async () => {
    const m = (await list("admin", "?gender=male")).body.total;
    const f = (await list("admin", "?gender=female")).body.total;
    const none = Object.values(store).filter((d) => !d.userId && !(d.studentSnapshot as { gender?: string })?.gender).length;
    expect(m + f + none).toBe(11);
  });

  it("invalid values are rejected with 400 and nothing is queried", async () => {
    for (const v of ["Male", "FEMALE", "x", "male,female", "%7B%24ne%3Anull%7D", "ذكر"]) {
      expect((await list("admin", `?gender=${v}`)).res.status, v).toBe(400);
    }
  });

  it("combines with domain, status, submission date, supervisor, search and order", async () => {
    expect(idsOf((await list("admin", "?gender=female&domain=math")).body)).toEqual(["g02", "g07"]);
    expect(idsOf((await list("admin", "?gender=female&domain=math&tab=approved")).body)).toEqual(["g02"]);
    expect(idsOf((await list("admin", "?gender=male&dateFrom=2025-04-01&dateTo=2025-05-31")).body)).toEqual(["g03", "g05"]);
    expect(idsOf((await list("admin", "?gender=female&reviewer=talentReviewer")).body)).toEqual(["g06"]);
    expect(idsOf((await list("admin", "?gender=male&q=Zed")).body)).toEqual(["g01", "g03", "g10"]); // search by account name AND gender
    expect(idsOf((await list("admin", "?gender=female&q=Zed")).body)).toEqual([]);
    const oldest = await list("admin", "?gender=male&order=oldest");
    expect(oldest.body.items.map((i: { id: string }) => i.id)).toEqual(["g01", "g03", "g05", "g08", "g10"]);
    expect(idsOf((await list("admin", "?gender=female&domain=unclassified")).body)).toEqual([]);
    expect(idsOf((await list("admin", "?gender=male&domain=unclassified")).body)).toEqual(["g10"]);
  });

  it("pagination and the total reflect the combined filters", async () => {
    const p1 = await list("admin", "?gender=male&page=1&limit=2");
    const p2 = await list("admin", "?gender=male&page=2&limit=2");
    const p3 = await list("admin", "?gender=male&page=3&limit=2");
    expect([p1.body.total, p2.body.total, p3.body.total]).toEqual([5, 5, 5]);
    expect([p1.body.items.length, p2.body.items.length, p3.body.items.length]).toEqual([2, 2, 1]);
    const seen = [...p1.body.items, ...p2.body.items, ...p3.body.items].map((i: { id: string }) => i.id);
    expect(new Set(seen).size).toBe(5);
  });

  const expectedByRole: Record<string, { domains: string[] }> = {
    mathReviewer: { domains: ["math"] },
    scienceReviewer: { domains: ["science"] },
    englishReviewer: { domains: ["english"] },
    talentReviewer: { domains: ["talent"] },
    studentGuidanceReviewer: { domains: ["studentGuidance"] },
    technicalReviewer: { domains: ["technical"] },
    sportsReviewer: { domains: ["sportsArts"] },
    culturalArabicReviewer: { domains: ["cultural", "arabic"] },
  };

  it.each(Object.keys(expectedByRole))("%s: gender filter narrows inside the own domain only and never widens it", async (role) => {
    const own = new Set(expectedByRole[role].domains);
    for (const g of ["male", "female"]) {
      const res = await list(role, `?gender=${g}`);
      expect(res.res.status).toBe(200);
      for (const id of idsOf(res.body)) {
        expect(own.has(String(store[id].reviewDomain)), `${role} saw ${id}`).toBe(true);
      }
      // same as the unfiltered own-scope result restricted to that gender
      const unfiltered = idsOf((await list(role)).body);
      expect(idsOf(res.body).every((id) => unfiltered.includes(id))).toBe(true);
    }
    // never any unclassified row, and spoofed scope parameters change nothing
    const spoof = await list(role, "?gender=male&domain=unclassified");
    expect(spoof.res.status).toBe(400);
    expect(idsOf((await list(role, "?gender=male&reviewer=admin&role=admin")).body).includes("g10")).toBe(false);
  });

  it("math supervisor: female → only the math rows of female students (linked + external snapshot)", async () => {
    expect(idsOf((await list("mathReviewer", "?gender=female")).body)).toEqual(["g02", "g07"]);
    expect(idsOf((await list("mathReviewer", "?gender=male")).body)).toEqual(["g01", "g08"]);
    expect((await list("mathReviewer", "?gender=all")).body.total).toBe(5);
  });

  it("the general supervisor and admin keep full access with the filter", async () => {
    expect((await list("supervisor", "?gender=female")).body.total).toBe(5);
    expect((await list("supervisor", "?gender=male")).body.total).toBe(5);
  });

  it("students and unrelated roles cannot use the list at all", async () => {
    expect((await list("student", "?gender=male")).res.status).toBe(403);
  });
});
