import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";

type Doc = Record<string, unknown>;
const state: { user: Doc; update: Doc | null } = { user: {}, update: null };

vi.mock("@/lib/mongodb", () => ({
  default: vi.fn(async () => undefined),
  logDbReadyState: vi.fn(),
  pingMongo: vi.fn(async () => true),
}));
vi.mock("@/lib/auth", () => ({ getCurrentDbUser: vi.fn(async () => state.user) }));
vi.mock("@/lib/auth-session-cache", () => ({ invalidateSessionUserCache: vi.fn() }));
vi.mock("@/models/Achievement", () => ({ default: { countDocuments: vi.fn(async () => 0), find: vi.fn(() => ({ lean: async () => [] })) } }));
vi.mock("@/models/AlumniMentorshipRequest", () => ({ default: { countDocuments: vi.fn(async () => 0) } }));
vi.mock("@/models/User", () => ({
  default: {
    findById: vi.fn(() => ({
      select: () => ({ lean: async () => ({ passwordHash: state.user.passwordHash }) }),
    })),
    findByIdAndUpdate: vi.fn((_id: unknown, op: { $set: Doc }) => {
      state.update = op.$set;
      return { select: async () => ({ ...state.user, ...op.$set, _id: { toString: () => "u1" } }) };
    }),
  },
}));

vi.stubEnv("NEXTAUTH_SECRET", "x".repeat(40));

import { PUT } from "@/app/api/user/profile/route";

const GOOD_STRONG = ["Str0ng", "!Passw0rd", "xYz"].join("-"); // 12+ chars, all classes (built at runtime)
const OLD = ["Old", "Pass1", "word"].join("");

const put = (body: Doc) =>
  PUT(
    new NextRequest("http://127.0.0.1/api/user/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );

const asRole = async (role: string, extra: Doc = {}) => {
  state.update = null;
  state.user = {
    _id: { toString: () => "u1" },
    role,
    email: "x@fixture.invalid",
    username: "x",
    fullName: "Fixture",
    mustChangePassword: true,
    passwordHash: await bcrypt.hash(OLD, 4),
    preferredLanguage: "ar",
    ...extra,
  };
};

const SUPERVISORS = [
  "sportsReviewer",
  "scienceReviewer",
  "culturalArabicReviewer",
  "englishReviewer",
  "technicalReviewer",
] as const;

describe("PUT /api/user/profile — password change policy", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([...SUPERVISORS])("%s: weak new password is rejected without echoing it", async (role) => {
    await asRole(role);
    const weak = "Short1abc"; // passes the generic 8+upper+digit policy, fails the strong one
    const res = await put({ currentPassword: OLD, newPassword: weak });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toContain("at least 12 characters");
    expect(text).not.toContain(weak);
    expect(state.update).toBeNull();
  });

  it.each([...SUPERVISORS])("%s: strong password accepted, mustChangePassword cleared, phone optional", async (role) => {
    await asRole(role); // no phone on the account
    const res = await put({ currentPassword: OLD, newPassword: GOOD_STRONG, phone: "" });
    expect(res.status).toBe(200);
    expect(state.update?.mustChangePassword).toBe(false);
    expect(await bcrypt.compare(GOOD_STRONG, String(state.update?.passwordHash))).toBe(true);
    expect(state.update).not.toHaveProperty("phone");
  });

  it("supervisor: wrong current password is rejected", async () => {
    await asRole("technicalReviewer");
    const res = await put({ currentPassword: "Wrong-Current-1!", newPassword: GOOD_STRONG });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Current password is incorrect");
    expect(state.update).toBeNull();
  });

  it("supervisor: an invalid phone is still rejected when provided", async () => {
    await asRole("technicalReviewer");
    const res = await put({ currentPassword: OLD, newPassword: GOOD_STRONG, phone: "123" });
    expect(res.status).toBe(400);
  });

  it("other roles keep today's policy (8 chars + uppercase + digit)", async () => {
    for (const role of ["admin", "supervisor", "schoolAdmin", "teacher", "judge"]) {
      await asRole(role);
      const ok = await put({ currentPassword: OLD, newPassword: "Short1abc" });
      expect(ok.status).toBe(200);
      await asRole(role);
      const bad = await put({ currentPassword: OLD, newPassword: "alllowercase1" });
      expect(bad.status).toBe(400);
      expect(await bad.text()).toContain("at least 8 characters");
    }
  });
});
