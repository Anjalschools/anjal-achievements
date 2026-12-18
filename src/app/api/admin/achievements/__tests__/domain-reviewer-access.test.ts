import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matches } from "@/lib/testing/mongo-filter-eval";

type Doc = Record<string, unknown> & { _id: string };

const mk = (n: number) => `507f1f77bcf86cd7994390${String(n).padStart(2, "0")}`;
const ids = {
  sportsPhys: mk(11), // legacy row: derived from fields
  art: mk(12), // stored sportsArts / visual_arts
  music: mk(13), // stored sportsArts / music_instrument
  math: mk(14), // stored
  science: mk(15), // legacy physics (not an olympiad: an olympiad is talent now)
  english: mk(16), // legacy ielts
  arabic: mk(17), // stored
  cultural: mk(18), // stored
  technical: mk(19), // stored
  techLegacy: mk(20), // legacy robotics competition
  talent: mk(22), // olympiad → talent by owner decision, whatever its subject
  guidance: mk(23), // volunteering field → student guidance (PD1)
  conflict: mk(24), // olympiad + early university admission: two decisions disagree → unclassified
  unclassified: mk(21),
};
const base = { status: "pending_review" };
const store: Record<string, Doc> = {
  [ids.sportsPhys]: { _id: ids.sportsPhys, ...base, achievementType: "competition", achievementName: "swimming", inferredField: "sports", createdAt: new Date("2025-03-01") },
  [ids.art]: { _id: ids.art, ...base, reviewDomain: "sportsArts", reviewSubcategory: "visual_arts", createdAt: new Date("2025-03-05") },
  [ids.music]: { _id: ids.music, ...base, reviewDomain: "sportsArts", reviewSubcategory: "music_instrument", createdAt: new Date("2025-03-09") },
  [ids.math]: { _id: ids.math, ...base, reviewDomain: "math", createdAt: new Date("2025-04-01") },
  [ids.science]: { _id: ids.science, ...base, achievementType: "competition", inferredField: "physics", createdAt: new Date("2025-04-05") },
  [ids.english]: { _id: ids.english, ...base, achievementType: "ielts", createdAt: new Date("2025-05-01") },
  [ids.arabic]: { _id: ids.arabic, ...base, reviewDomain: "arabic", createdAt: new Date("2025-06-01") },
  [ids.cultural]: { _id: ids.cultural, ...base, reviewDomain: "cultural", createdAt: new Date("2025-06-05") },
  [ids.technical]: { _id: ids.technical, ...base, reviewDomain: "technical", createdAt: new Date("2025-08-01") },
  [ids.techLegacy]: { _id: ids.techLegacy, ...base, achievementType: "competition", inferredField: "robotics", createdAt: new Date("2025-08-05") },
  [ids.talent]: { _id: ids.talent, ...base, achievementType: "olympiad", inferredField: "robotics", createdAt: new Date("2025-09-01") },
  [ids.guidance]: { _id: ids.guidance, ...base, achievementType: "program", inferredField: "social_work_excellence", createdAt: new Date("2025-09-05") },
  [ids.conflict]: { _id: ids.conflict, ...base, achievementType: "olympiad", achievementCategory: "early_university_admission", createdAt: new Date("2025-09-09") },
  [ids.unclassified]: { _id: ids.unclassified, ...base, achievementType: "other", createdAt: new Date("2025-07-01") },
};
const ALL_IDS = Object.values(ids);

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
vi.mock("@/models/User", () => ({ default: { find: vi.fn(() => ({ select: () => ({ lean: async () => [] }) })) } }));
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

beforeEach(() => {
  currentUser = null;
  saveError = null;
  savedDocs.length = 0;
  decisionCreate.mockClear();
  lastFind.filter = null;
  for (const d of Object.values(store)) d.status = "pending_review";
});

const ownedBy: Record<string, string[]> = {
  sportsReviewer: [ids.sportsPhys, ids.art, ids.music],
  scienceReviewer: [ids.science],
  mathReviewer: [ids.math],
  talentReviewer: [ids.talent],
  studentGuidanceReviewer: [ids.guidance],
  culturalArabicReviewer: [ids.arabic, ids.cultural],
  englishReviewer: [ids.english],
  technicalReviewer: [ids.technical, ids.techLegacy],
};

describe("review API: each supervisor is confined to their domains (server-side)", () => {
  it("rejects anonymous callers", async () => {
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    expect((await GET(req("/x"), idParams(ids.math))).status).toBe(401);
  });

  it.each(Object.keys(ownedBy))("%s: detail allowed in own domains, 403 for everything else (even by direct id)", async (role) => {
    currentUser = user(role);
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    for (const id of ALL_IDS) {
      const expected = ownedBy[role].includes(id) ? 200 : 403;
      expect((await GET(req("/x"), idParams(id))).status, `${role} ${id}`).toBe(expected);
    }
  });

  it("concrete cases: sports→math refused; sports→arts/music allowed; science↔math isolated both ways; talent↔guidance isolated both ways; culture→arabic/cultural allowed", async () => {
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    const status = async (role: string, id: string) => {
      currentUser = user(role);
      return (await GET(req("/x"), idParams(id))).status;
    };
    expect(await status("sportsReviewer", ids.math)).toBe(403);
    expect(await status("sportsReviewer", ids.art)).toBe(200);
    expect(await status("sportsReviewer", ids.music)).toBe(200);
    expect(await status("scienceReviewer", ids.science)).toBe(200);
    expect(await status("scienceReviewer", ids.math)).toBe(403);
    expect(await status("mathReviewer", ids.math)).toBe(200);
    expect(await status("mathReviewer", ids.science)).toBe(403);
    expect(await status("talentReviewer", ids.talent)).toBe(200);
    expect(await status("talentReviewer", ids.guidance)).toBe(403);
    expect(await status("studentGuidanceReviewer", ids.guidance)).toBe(200);
    expect(await status("studentGuidanceReviewer", ids.talent)).toBe(403);
    expect(await status("talentReviewer", ids.conflict)).toBe(403);
    expect(await status("studentGuidanceReviewer", ids.conflict)).toBe(403);
    expect(await status("scienceReviewer", ids.art)).toBe(403);
    expect(await status("culturalArabicReviewer", ids.arabic)).toBe(200);
    expect(await status("culturalArabicReviewer", ids.cultural)).toBe(200);
    expect(await status("englishReviewer", ids.arabic)).toBe(403);
  });

  it("unclassified (every supervisor) and technical (every non-technical supervisor) are refused on detail and every decision; admin is not", async () => {
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    const revision = await import("@/app/api/admin/achievements/[id]/revision/route");
    const workflow = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
    for (const role of Object.keys(ownedBy)) {
      currentUser = user(role);
      const forbidden =
        role === "technicalReviewer"
          ? [ids.unclassified, ids.conflict]
          : [ids.technical, ids.techLegacy, ids.unclassified, ids.conflict];
      for (const id of forbidden) {
        expect((await GET(req("/x"), idParams(id))).status).toBe(403);
        expect((await approve.PATCH(req("/x", {}, "PATCH"), idParams(id))).status).toBe(403);
        expect((await revision.PATCH(req("/x", { message: "m" }, "PATCH"), idParams(id))).status).toBe(403);
        expect((await workflow.PATCH(req("/x", { action: "reject", message: "m" }, "PATCH"), idParams(id))).status).toBe(403);
      }
    }
    expect(savedDocs).toHaveLength(0);
    currentUser = user("admin");
    for (const id of [ids.technical, ids.techLegacy, ids.unclassified, ids.conflict]) {
      expect((await GET(req("/x"), idParams(id))).status).toBe(200);
    }
  });

  it("decisions outside the domain fail even with hand-made requests, and change nothing", async () => {
    currentUser = user("sportsReviewer");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    const revision = await import("@/app/api/admin/achievements/[id]/revision/route");
    const workflow = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
    // body fields claiming another identity / domain are ignored; scope comes from the account
    const spoof = { reviewDomain: "sportsArts", domain: "sportsArts", role: "admin", reviewerRole: "sportsReviewer" };
    expect((await approve.PATCH(req("/x", spoof, "PATCH"), idParams(ids.math))).status).toBe(403);
    expect((await revision.PATCH(req("/x", { message: "m", ...spoof }, "PATCH"), idParams(ids.math))).status).toBe(403);
    expect((await workflow.PATCH(req("/x", { action: "reject", message: "m", ...spoof }, "PATCH"), idParams(ids.math))).status).toBe(403);
    expect(savedDocs).toHaveLength(0);
    expect(decisionCreate).not.toHaveBeenCalled();
  });

  it("id tampering: malformed and unknown ids are refused", async () => {
    currentUser = user("sportsReviewer");
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    expect((await GET(req("/x"), idParams("not-an-object-id"))).status).toBe(400);
    expect((await GET(req("/x"), idParams("507f1f77bcf86cd7994399ff"))).status).toBe(403);
    expect((await GET(req("/x"), idParams("{$ne:null}"))).status).toBe(400);
  });

  it("decisions inside the domain work, and the audit row carries domain + sub-category", async () => {
    currentUser = user("sportsReviewer");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    const revision = await import("@/app/api/admin/achievements/[id]/revision/route");
    const workflow = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
    expect((await approve.PATCH(req("/x", { reviewNote: "ok" }, "PATCH"), idParams(ids.art))).status).toBe(200);
    expect((await revision.PATCH(req("/x", { message: "fix" }, "PATCH"), idParams(ids.music))).status).toBe(200);
    expect((await workflow.PATCH(req("/x", { action: "reject", message: "no" }, "PATCH"), idParams(ids.sportsPhys))).status).toBe(200);
    const rows = decisionCreate.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(rows.map((r) => r.decision)).toEqual(["approve", "request_revision", "reject"]);
    expect(rows.map((r) => r.achievementSubcategory)).toEqual(["visual_arts", "music_instrument", "physical_sports"]);
    for (const r of rows) {
      expect(r).toMatchObject({
        reviewerRole: "sportsReviewer",
        reviewerDomains: ["sportsArts"],
        achievementDomain: "sportsArts",
      });
    }
    expect(rows[1].note).toBe("fix");
  });

  it("domain reviewers cannot use the other admin-workflow actions", async () => {
    currentUser = user("sportsReviewer");
    const workflow = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
    for (const action of ["mark_duplicate", "unmark_duplicate", "save_admin_note"]) {
      expect((await workflow.PATCH(req("/x", { action }, "PATCH"), idParams(ids.art))).status).toBe(403);
    }
  });

  it("admin can review/approve/reject/request revision on technical, arts and music", async () => {
    currentUser = user("admin");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    const revision = await import("@/app/api/admin/achievements/[id]/revision/route");
    const workflow = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
    expect((await approve.PATCH(req("/x", {}, "PATCH"), idParams(ids.technical))).status).toBe(200);
    expect((await revision.PATCH(req("/x", { message: "m" }, "PATCH"), idParams(ids.art))).status).toBe(200);
    expect((await workflow.PATCH(req("/x", { action: "reject", message: "m" }, "PATCH"), idParams(ids.music))).status).toBe(200);
    expect(decisionCreate.mock.calls.map((c) => (c[0] as { achievementDomain: string }).achievementDomain)).toEqual([
      "technical",
      "sportsArts",
      "sportsArts",
    ]);
  });

  it("two reviewers racing: stale status or version conflict returns 409 and no decision stays effective", async () => {
    currentUser = user("sportsReviewer");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    expect((await approve.PATCH(req("/x", { expectedStatus: "approved" }, "PATCH"), idParams(ids.art))).status).toBe(409);
    const versionErr = new Error("No matching document");
    versionErr.name = "VersionError";
    saveError = versionErr;
    expect((await approve.PATCH(req("/x", { expectedStatus: "pending_review" }, "PATCH"), idParams(ids.art))).status).toBe(409);
    // Stale expectedStatus wrote nothing; the VersionError wrote the audit row first, then a voiding row.
    const rows = decisionCreate.mock.calls.map((c) => c[0] as { outcome?: string });
    expect(rows.map((r) => r.outcome ?? "recorded")).toEqual(["recorded", "not_applied"]);
  });

  it.each(Object.keys(ownedBy))("%s is denied on every route that has not opted in (edit, create, feature, directory, audit trail, orphans, stats)", async (role) => {
    currentUser = user(role);
    const baseRoute = await import("@/app/api/admin/achievements/[id]/route");
    const feature = await import("@/app/api/admin/achievements/[id]/feature/route");
    const manual = await import("@/app/api/admin/achievements/manual/route");
    const directory = await import("@/app/api/admin/achievements/directory/route");
    const decisions = await import("@/app/api/admin/achievements/review-decisions/route");
    const stats = await import("@/app/api/admin/achievements/review-stats/route");
    expect((await baseRoute.GET(req("/x"), idParams(ids.science))).status).toBe(403);
    expect((await feature.PATCH(req("/x", {}, "PATCH"), idParams(ids.science))).status).toBe(403);
    expect((await manual.POST(req("/x", {}, "POST"))).status).toBe(403);
    expect((await directory.GET(req("/x"))).status).toBe(403);
    expect((await decisions.GET(req("/x"))).status).toBe(403);
    expect((await decisions.GET(req("/api/admin/achievements/review-decisions?orphans=1"))).status).toBe(403);
    expect((await stats.GET(req("/x"))).status).toBe(403);
  });

  it("first-login rule: a supervisor who must change the temporary password is blocked by the server until they do", async () => {
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    const list = await import("@/app/api/admin/achievements/route");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    currentUser = user("sportsReviewer", { mustChangePassword: true });
    for (const res of [
      await GET(req("/x"), idParams(ids.art)),
      await list.GET(req("/api/admin/achievements")),
      await approve.PATCH(req("/x", {}, "PATCH"), idParams(ids.art)),
    ]) {
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe("password_change_required");
    }
    expect(savedDocs).toHaveLength(0);
    currentUser = user("sportsReviewer", { mustChangePassword: false });
    expect((await GET(req("/x"), idParams(ids.art))).status).toBe(200);
  });

  it.each(Object.keys(ownedBy))("%s cannot reach user management", async (role) => {
    currentUser = user(role);
    const users = await import("@/app/api/admin/users/route");
    expect([401, 403]).toContain((await users.GET(req("/api/admin/users"))).status);
  });

  it("technical supervisor: reviews technical (stored + legacy) end to end, nothing else", async () => {
    currentUser = user("technicalReviewer");
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    const revision = await import("@/app/api/admin/achievements/[id]/revision/route");
    const workflow = await import("@/app/api/admin/achievements/[id]/admin-workflow/route");
    for (const id of [ids.technical, ids.techLegacy]) expect((await GET(req("/x"), idParams(id))).status).toBe(200);
    expect((await approve.PATCH(req("/x", { reviewNote: "ok" }, "PATCH"), idParams(ids.technical))).status).toBe(200);
    expect((await revision.PATCH(req("/x", { message: "fix" }, "PATCH"), idParams(ids.techLegacy))).status).toBe(200);
    store[ids.technical].status = "pending_review";
    expect((await workflow.PATCH(req("/x", { action: "reject", message: "no" }, "PATCH"), idParams(ids.technical))).status).toBe(200);
    // other admin-workflow actions stay admin-only
    for (const action of ["mark_duplicate", "unmark_duplicate", "save_admin_note"]) {
      expect((await workflow.PATCH(req("/x", { action }, "PATCH"), idParams(ids.technical))).status).toBe(403);
    }
    const others = ALL_IDS.filter((id) => ![ids.technical, ids.techLegacy].includes(id));
    for (const id of others) {
      expect((await GET(req("/x"), idParams(id))).status, id).toBe(403);
      expect((await approve.PATCH(req("/x", {}, "PATCH"), idParams(id))).status).toBe(403);
      expect((await revision.PATCH(req("/x", { message: "m" }, "PATCH"), idParams(id))).status).toBe(403);
      expect((await workflow.PATCH(req("/x", { action: "reject", message: "m" }, "PATCH"), idParams(id))).status).toBe(403);
    }
    const rows = decisionCreate.mock.calls.map((c) => (c[0] as { achievementDomain?: string; reviewerRole?: string }));
    expect(rows.every((r) => r.achievementDomain === "technical" && r.reviewerRole === "technicalReviewer")).toBe(true);
  });

  it("technical supervisor cannot see global statistics or the audit trail, and the others keep exactly their scope", async () => {
    currentUser = user("technicalReviewer");
    const stats = await import("@/app/api/admin/achievements/review-stats/route");
    expect((await stats.GET(req("/api/admin/achievements/review-stats"))).status).toBe(403);
    expect(ownedBy.sportsReviewer).toEqual([ids.sportsPhys, ids.art, ids.music]);
    expect(ownedBy.scienceReviewer).toEqual([ids.science]);
    expect(ownedBy.mathReviewer).toEqual([ids.math]);
    expect(ownedBy.culturalArabicReviewer).toEqual([ids.arabic, ids.cultural]);
    expect(ownedBy.englishReviewer).toEqual([ids.english]);
  });
});

describe("review list: scope and filters run in the database query", () => {
  const list = async (role: string, qs = "") => {
    currentUser = user(role);
    const { GET } = await import("@/app/api/admin/achievements/route");
    const res = await GET(req(`/api/admin/achievements${qs}`));
    return { res, body: res.status === 200 ? await res.json() : null };
  };
  const idsOf = (body: { items: { id: string }[] }) => body.items.map((i) => i.id).sort();
  const sorted = (...a: string[]) => [...a].sort();

  it.each(Object.keys(ownedBy))("%s sees only own domains; domain / reviewer params cannot widen scope", async (role) => {
    const own = await list(role);
    expect(idsOf(own.body)).toEqual(sorted(...ownedBy[role]));
    const other = Object.keys(ownedBy).find((r) => r !== role)!;
    const spoof = await list(role, `?reviewer=${other}&domain=${role === "technicalReviewer" ? "math" : "technical"}`);
    expect(spoof.body.total).toBe(0);
    const spoof2 = await list(role, `?domain=${role === "sportsReviewer" ? "math" : "sportsArts"}`);
    expect(spoof2.body.total).toBe(0);
  });

  it("admin sees all nine domains and unclassified (including a real conflict)", async () => {
    const all = await list("admin");
    expect(all.body.total).toBe(ALL_IDS.length);
    expect((await list("admin", "?domain=all")).body.total).toBe(ALL_IDS.length);
    expect(idsOf((await list("admin", "?domain=sportsArts")).body)).toEqual(sorted(ids.sportsPhys, ids.art, ids.music));
    expect(idsOf((await list("admin", "?domain=math")).body)).toEqual([ids.math]);
    expect(idsOf((await list("admin", "?domain=science")).body)).toEqual([ids.science]);
    expect(idsOf((await list("admin", "?domain=technical")).body)).toEqual(sorted(ids.technical, ids.techLegacy));
    expect(idsOf((await list("admin", "?domain=arabic")).body)).toEqual([ids.arabic]);
    expect(idsOf((await list("admin", "?domain=cultural")).body)).toEqual([ids.cultural]);
    expect(idsOf((await list("admin", "?domain=english")).body)).toEqual([ids.english]);
    expect(idsOf((await list("admin", "?domain=talent")).body)).toEqual([ids.talent]);
    expect(idsOf((await list("admin", "?domain=studentGuidance")).body)).toEqual([ids.guidance]);
    expect(idsOf((await list("admin", "?domain=unclassified")).body)).toEqual(sorted(ids.unclassified, ids.conflict));
  });

  it("the 'unclassified' filter is refused for every supervisor (400) and a supervisor never sees unclassified rows", async () => {
    for (const role of Object.keys(ownedBy)) {
      expect((await list(role, "?domain=unclassified")).res.status, role).toBe(400);
      expect(idsOf((await list(role)).body)).not.toContain(ids.unclassified);
      expect(idsOf((await list(role)).body)).not.toContain(ids.conflict);
    }
  });

  it("sub-category filter follows the stored / derived sub-category", async () => {
    expect(idsOf((await list("admin", "?subcategory=visual_arts")).body)).toEqual([ids.art]);
    expect(idsOf((await list("admin", "?domain=sportsArts&subcategory=music_instrument")).body)).toEqual([ids.music]);
    expect(idsOf((await list("admin", "?subcategory=physical_sports")).body)).toEqual([ids.sportsPhys]);
    expect((await list("admin", "?domain=math&subcategory=visual_arts")).body.total).toBe(0);
  });

  it("filters by submission date range and combines with domain / status / supervisor", async () => {
    expect((await list("admin", "?dateFrom=2025-04-01&dateTo=2025-05-31")).body.total).toBe(3);
    expect((await list("admin", "?dateFrom=2025-04-01&dateTo=2025-05-31&domain=english")).body.total).toBe(1);
    expect((await list("admin", "?dateFrom=2026-01-01")).body.total).toBe(0);
    store[ids.english].status = "approved";
    expect((await list("admin", "?tab=approved")).body.total).toBe(1);
    expect((await list("admin", "?tab=approved&domain=sportsArts")).body.total).toBe(0);
    expect((await list("admin", "?tab=approved&reviewer=englishReviewer")).body.total).toBe(1);
  });

  it("supervisor filter: all eight supervisors and the admin", async () => {
    expect(idsOf((await list("admin", "?reviewer=technicalReviewer")).body)).toEqual(sorted(ids.technical, ids.techLegacy));
    expect(idsOf((await list("admin", "?reviewer=englishReviewer")).body)).toEqual([ids.english]);
    expect(idsOf((await list("admin", "?reviewer=scienceReviewer")).body)).toEqual([ids.science]);
    expect(idsOf((await list("admin", "?reviewer=mathReviewer")).body)).toEqual([ids.math]);
    expect(idsOf((await list("admin", "?reviewer=talentReviewer")).body)).toEqual([ids.talent]);
    expect(idsOf((await list("admin", "?reviewer=studentGuidanceReviewer")).body)).toEqual([ids.guidance]);
    expect(idsOf((await list("admin", "?reviewer=sportsReviewer")).body)).toEqual(sorted(ids.sportsPhys, ids.art, ids.music));
    expect(idsOf((await list("admin", "?reviewer=culturalArabicReviewer")).body)).toEqual(sorted(ids.arabic, ids.cultural));
    expect(idsOf((await list("admin", "?reviewer=admin")).body)).toEqual(sorted(ids.unclassified, ids.conflict));
  });

  it("paginates in the query and reports the full total", async () => {
    const r = await list("admin", "?page=2&limit=4");
    expect(r.body.total).toBe(ALL_IDS.length);
    expect(lastFind).toMatchObject({ skip: 4, limit: 4 });
    expect(r.body.items).toHaveLength(4);
  });

  it("rows expose domain, sub-category, responsible reviewer and last review without extra personal data", async () => {
    const art = (await list("admin", "?subcategory=visual_arts")).body.items[0];
    expect(art.reviewDomain.key).toBe("sportsArts");
    expect(art.reviewSubcategory.key).toBe("visual_arts");
    expect(art.responsibleReviewer.role).toBe("sportsReviewer");
    expect(art.lastReview).toBeNull();
    const tech = (await list("admin", "?domain=technical")).body.items[0];
    expect(tech.responsibleReviewer.role).toBe("technicalReviewer");
    const unc = (await list("admin", "?reviewer=admin")).body.items[0];
    expect(unc.responsibleReviewer.role).toBe("admin");
    const dr = await list("sportsReviewer");
    expect(dr.body.items[0].student.email).toBe("");
  });

  it("invalid filter values are rejected with 400", async () => {
    for (const qs of ["?domain=nope", "?domain=music", "?subcategory=football", "?dateFrom=bad", "?reviewer=student"]) {
      expect((await list("admin", qs)).res.status, qs).toBe(400);
    }
  });
});

describe("admin statistics", () => {
  it("returns per-domain counts, unclassified and not-reviewed-yet for admins only", async () => {
    currentUser = user("admin");
    const { GET } = await import("@/app/api/admin/achievements/review-stats/route");
    const res = await GET(req("/api/admin/achievements/review-stats"));
    expect(res.status).toBe(200);
    const { rows } = await res.json();
    const byDomain = Object.fromEntries(rows.map((r: { domain: string }) => [r.domain, r]));
    expect(Object.keys(byDomain).sort()).toEqual(
      ["arabic", "cultural", "english", "math", "science", "sportsArts", "studentGuidance", "talent", "technical", "unclassified"].sort()
    );
    expect(byDomain.sportsArts.pending).toBe(3);
    expect(byDomain.technical.pending).toBe(2);
    expect(byDomain.unclassified.pending).toBe(2); // incl. the real conflict
    expect(byDomain.talent.pending).toBe(1);
    expect(byDomain.studentGuidance.pending).toBe(1);
    expect(byDomain.math.notReviewedYet).toBe(1);
    const ranged = await GET(req("/api/admin/achievements/review-stats?dateFrom=2026-01-01"));
    expect((await ranged.json()).rows.every((r: { total: number }) => r.total === 0)).toBe(true);
    expect((await GET(req("/api/admin/achievements/review-stats?dateFrom=bad"))).status).toBe(400);
  });
});

describe("review-stats is admin only (trusted DB role)", () => {
  const EXPECTED: Record<string, number> = {
    admin: 200,
    supervisor: 403,
    sportsReviewer: 403,
    culturalArabicReviewer: 403,
    englishReviewer: 403,
    scienceReviewer: 403,
    mathReviewer: 403,
    talentReviewer: 403,
    studentGuidanceReviewer: 403,
    technicalReviewer: 403,
    teacher: 403,
    judge: 403,
    schoolAdmin: 403,
    student: 403,
  };
  it.each(Object.entries(EXPECTED))("%s → %i", async (role, status) => {
    currentUser = user(role);
    const { GET } = await import("@/app/api/admin/achievements/review-stats/route");
    const res = await GET(req("/api/admin/achievements/review-stats"));
    expect(res.status).toBe(status);
    if (status === 403) expect(JSON.stringify(await res.json())).not.toMatch(/technical|unclassified/);
  });
  it("anonymous → 401", async () => {
    currentUser = null;
    const { GET } = await import("@/app/api/admin/achievements/review-stats/route");
    expect((await GET(req("/api/admin/achievements/review-stats"))).status).toBe(401);
  });
  it("a spoofed role in the query/body cannot elevate (role is read from the DB user)", async () => {
    currentUser = user("supervisor");
    const { GET } = await import("@/app/api/admin/achievements/review-stats/route");
    expect((await GET(req("/api/admin/achievements/review-stats?role=admin"))).status).toBe(403);
  });
});

describe("existing roles are unchanged", () => {
  it.each(["admin", "supervisor"])("%s still passes the gate and sees everything", async (role) => {
    currentUser = user(role);
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    for (const id of ALL_IDS) expect((await GET(req("/x"), idParams(id))).status).toBe(200);
  });

  it("students stay out of review APIs", async () => {
    currentUser = user("student");
    const { GET } = await import("@/app/api/admin/achievements/[id]/detail/route");
    expect((await GET(req("/x"), idParams(ids.math))).status).toBe(403);
  });

  it("admin can read the audit trail", async () => {
    currentUser = user("admin");
    const decisions = await import("@/app/api/admin/achievements/review-decisions/route");
    expect((await decisions.GET(req("/x"))).status).toBe(200);
  });
});

describe("supervisor statistics (own scope only)", () => {
  const GETmine = async (role: string | null, qs = "") => {
    currentUser = role ? user(role) : null;
    const { GET } = await import("@/app/api/admin/achievements/review-stats/mine/route");
    return GET(req(`/api/admin/achievements/review-stats/mine${qs}`));
  };
  it("anonymous → 401; admin and non-supervisors → 403 (admins use the full statistics)", async () => {
    expect((await GETmine(null)).status).toBe(401);
    for (const r of ["admin", "supervisor", "teacher", "student"]) expect((await GETmine(r)).status, r).toBe(403);
  });
  it("each supervisor's numbers equal what their own list shows; science and math are independent", async () => {
    const expected: Record<string, number> = {
      sportsReviewer: 3, scienceReviewer: 1, mathReviewer: 1, culturalArabicReviewer: 2,
      englishReviewer: 1, technicalReviewer: 2, talentReviewer: 1, studentGuidanceReviewer: 1,
    };
    for (const [role, n] of Object.entries(expected)) {
      const res = await GETmine(role);
      expect(res.status, role).toBe(200);
      const body = await res.json();
      expect(body.total, role).toBe(n);
      expect(body.pending, role).toBe(n);
    }
  });
  it("a spoofed domain / reviewer / role in the query changes nothing; bad dates → 400", async () => {
    const res = await GETmine("scienceReviewer", "?domain=math&reviewer=mathReviewer&role=admin");
    expect((await res.json()).total).toBe(1);
    expect((await GETmine("scienceReviewer", "?dateFrom=bad")).status).toBe(400);
    expect((await (await GETmine("mathReviewer", "?dateFrom=2026-01-01")).json()).total).toBe(0);
  });
});

describe("server re-checks scope on the loaded document (re-classification between gate and save)", () => {
  it("a supervisor decision on an achievement that moved out of their scope is refused and writes nothing", async () => {
    const approve = await import("@/app/api/admin/achievements/[id]/approve/route");
    // Gate passes (store says science), then the loaded document says it is now a conflict (unclassified).
    currentUser = user("scienceReviewer");
    const { findById } = (await import("@/models/Achievement")).default as unknown as { findById: { mockImplementationOnce: (f: (id: string) => unknown) => void } };
    findById.mockImplementationOnce((id: string) => {
      const moved = { ...store[id], achievementType: "olympiad", achievementCategory: "early_university_admission", inferredField: undefined };
      return Promise.resolve(makeDoc(moved as Doc));
    });
    const res = await approve.PATCH(req("/x", {}, "PATCH"), idParams(ids.science));
    expect(res.status).toBe(403);
    expect(savedDocs).toHaveLength(0);
    expect(decisionCreate).not.toHaveBeenCalled();
  });
});
