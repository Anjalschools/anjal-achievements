import { createHmac } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const rows = new Map<string, Record<string, unknown>>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  }),
}));
vi.mock("@/lib/mongodb", () => ({
  default: vi.fn(),
  logDbReadyState: vi.fn(),
  pingMongo: vi.fn(async () => true),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(async () => null) }));
vi.mock("bcryptjs", () => ({
  default: { compare: async (password: string) => password === "correct-test-password" },
}));
vi.mock("@/models/User", () => {
  const query = (row: Record<string, unknown> | undefined) => ({
    select: () => ({ lean: async () => (row ? { ...row } : null) }),
  });
  return {
    default: {
      findById: (id: string) => query(rows.get(id)),
      findOne: ({ email }: { email: string }) =>
        query([...rows.values()].find((r) => r.email === email)),
      updateOne: async ({ _id }: { _id: string }, update: { $push?: { revokedSessions?: unknown } }) => {
        const row = rows.get(String(_id));
        if (row && update.$push?.revokedSessions) {
          row.revokedSessions = [...((row.revokedSessions as unknown[]) ?? []), update.$push.revokedSessions];
        }
        return {};
      },
    },
  };
});

import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { getCurrentDbUser } from "@/lib/auth";
import { clearAllSessionUserCache } from "@/lib/auth-session-cache";
import { createSessionToken, SESSION_MAX_AGE_SECONDS } from "@/lib/session-token";

const ADMIN_ID = "64b000000000000000000001";
const STUDENT_ID = "64b000000000000000000002";
const SECRET = "test-only-session-secret-0123456789abcdef";

const loginRequest = (password: string) =>
  new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: "admin@example.test", password }),
  });

const signIn = () => jar.set("session", createSessionToken(ADMIN_ID, "hash-v1"));

const currentUserId = async () => (await getCurrentDbUser())?._id ?? null;

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  jar.clear();
  rows.clear();
  clearAllSessionUserCache();
  for (const [id, email, role] of [
    [ADMIN_ID, "admin@example.test", "admin"],
    [STUDENT_ID, "student@example.test", "student"],
  ]) {
    rows.set(id, { _id: id, email, role, status: "active", passwordHash: "hash-v1" });
  }
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cookie validation", () => {
  it.each([
    ["userId", ADMIN_ID],
    ["userEmail", "admin@example.test"],
    ["session", ADMIN_ID],
  ])("requires a signed session (%s)", async (name, value) => {
    jar.set(name, value);
    expect(await getCurrentDbUser()).toBeNull();
  });
});

describe("session tokens", () => {
  it("accepts a valid token and never exposes the password hash", async () => {
    signIn();
    const user = await getCurrentDbUser();
    expect(user?._id).toBe(ADMIN_ID);
    expect(user).not.toHaveProperty("passwordHash");
  });

  it("rejects a payload swapped onto another account's signature", async () => {
    const [body, signature] = createSessionToken(STUDENT_ID, "hash-v1").split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...payload, sub: ADMIN_ID })).toString("base64url");
    jar.set("session", `${forged}.${signature}`);
    expect(await getCurrentDbUser()).toBeNull();
  });

  it("rejects an altered or truncated signature", async () => {
    const token = createSessionToken(ADMIN_ID, "hash-v1");
    for (const bad of [`${token.slice(0, -4)}AAAA`, token.slice(0, -1), `${token}.x`, token.split(".")[0]]) {
      jar.set("session", bad);
      expect(await getCurrentDbUser()).toBeNull();
    }
  });

  it("rejects a token signed with a different secret", async () => {
    const body = Buffer.from(
      JSON.stringify({ sub: ADMIN_ID, pv: "x", exp: Math.floor(Date.now() / 1000) + 60 })
    ).toString("base64url");
    const signature = createHmac("sha256", "another-secret-another-secret-another")
      .update(`session-token:${body}`)
      .digest("base64url");
    jar.set("session", `${body}.${signature}`);
    expect(await getCurrentDbUser()).toBeNull();
  });

  it("rejects an expired token, including when the user is cached", async () => {
    vi.useFakeTimers();
    signIn();
    expect(await currentUserId()).toBe(ADMIN_ID);
    vi.advanceTimersByTime((SESSION_MAX_AGE_SECONDS + 1) * 1000);
    expect(await getCurrentDbUser()).toBeNull();
  });

  it.each([[""], ["too-short"]])("fails closed when the secret is %j", async (secret) => {
    signIn();
    expect(await currentUserId()).toBe(ADMIN_ID);
    vi.stubEnv("NEXTAUTH_SECRET", secret);
    expect(await getCurrentDbUser()).toBeNull();
    expect(() => createSessionToken(ADMIN_ID, "hash-v1")).toThrow();
    const response = await login(loginRequest("correct-test-password"));
    expect(response.status).toBe(503);
    expect(response.cookies.get("session")).toBeUndefined();
  });

  it("rejects a token for a suspended or deleted account", async () => {
    signIn();
    rows.get(ADMIN_ID)!.status = "suspended";
    expect(await getCurrentDbUser()).toBeNull();
    rows.delete(ADMIN_ID);
    expect(await getCurrentDbUser()).toBeNull();
  });

  it("rejects a token issued before a password change", async () => {
    signIn();
    rows.get(ADMIN_ID)!.passwordHash = "hash-v2";
    expect(await getCurrentDbUser()).toBeNull();
  });

  it("accepts a new token after a password change while the old user is cached", async () => {
    signIn();
    expect(await currentUserId()).toBe(ADMIN_ID);
    rows.get(ADMIN_ID)!.passwordHash = "hash-v2";
    jar.set("session", createSessionToken(ADMIN_ID, "hash-v2"));
    expect(await currentUserId()).toBe(ADMIN_ID);
  });
});

describe("login and logout", () => {
  it("issues a session that authenticates the signed-in user", async () => {
    const response: NextResponse = await login(loginRequest("correct-test-password"));
    expect(response.status).toBe(200);
    const cookie = response.cookies.get("session")!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", maxAge: SESSION_MAX_AGE_SECONDS });
    expect(response.cookies.get("userId")?.value).toBe("");
    expect(response.cookies.get("userEmail")?.value).toBe("");
    jar.set("session", cookie.value);
    expect(await currentUserId()).toBe(ADMIN_ID);
  });

  it("issues nothing for a wrong password", async () => {
    const response = await login(loginRequest("wrong"));
    expect(response.status).toBe(401);
    expect(response.cookies.get("session")).toBeUndefined();
  });

  it("expires the session cookie on logout", async () => {
    const response = await logout(new NextRequest("http://localhost/api/auth/logout", { method: "POST" }));
    expect(response.cookies.get("session")).toMatchObject({ value: "", maxAge: 0 });
  });
});

describe("account state, roles and tampering", () => {
  it.each(["inactive", "suspended"])("does not let a %s account sign in", async (status) => {
    rows.get(ADMIN_ID)!.status = status;
    const response = await login(loginRequest("correct-test-password"));
    expect(response.status).toBe(403);
    expect(response.cookies.get("session")).toBeUndefined();
  });

  it.each(["student", "admin", "judge", "supervisor", "schoolAdmin", "teacher"])(
    "signs in a %s and takes the role from the database",
    async (role) => {
      rows.get(ADMIN_ID)!.role = role;
      const response = await login(loginRequest("correct-test-password"));
      jar.set("session", response.cookies.get("session")!.value);
      expect((await getCurrentDbUser())?.role).toBe(role);
    }
  );

  it("ignores identity and role cookies sent alongside a valid session", async () => {
    jar.set("session", createSessionToken(STUDENT_ID, "hash-v1"));
    jar.set("userId", ADMIN_ID);
    jar.set("userEmail", "admin@example.test");
    jar.set("role", "admin");
    const user = await getCurrentDbUser();
    expect(user).toMatchObject({ _id: STUDENT_ID, role: "student" });
  });

  it.each(["role", "exp"])("rejects a payload whose %s was edited", async (field) => {
    const [body, signature] = createSessionToken(STUDENT_ID, "hash-v1").split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    const edited = Buffer.from(
      JSON.stringify({ ...payload, [field]: field === "role" ? "admin" : payload.exp + 999 })
    ).toString("base64url");
    jar.set("session", `${edited}.${signature}`);
    expect(await getCurrentDbUser()).toBeNull();
  });

  it.each(["", ".", "..", "not-a-token", "%%%.%%%", "a".repeat(5000)])(
    "rejects a corrupt cookie (case %#)",
    async (value) => {
      jar.set("session", value);
      expect(await getCurrentDbUser()).toBeNull();
    }
  );

  it("fails closed in production without a secret", async () => {
    signIn();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_SECRET", "");
    expect(await getCurrentDbUser()).toBeNull();
    expect((await login(loginRequest("correct-test-password"))).status).toBe(503);
  });

  it("marks the session cookie Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await login(loginRequest("correct-test-password"));
    expect(response.cookies.get("session")).toMatchObject({ secure: true, path: "/" });
  });
});

describe("logout revokes the session server-side", () => {
  const logoutWith = (token: string) => {
    const request = new NextRequest("http://localhost/api/auth/logout", { method: "POST" });
    request.cookies.set("session", token);
    return logout(request);
  };

  it("rejects a copy of the token afterwards, even if the user was cached", async () => {
    const token = createSessionToken(ADMIN_ID, "hash-v1");
    const otherDevice = createSessionToken(ADMIN_ID, "hash-v1");
    jar.set("session", token);
    expect(await currentUserId()).toBe(ADMIN_ID);

    await logoutWith(token);

    expect(await getCurrentDbUser()).toBeNull();
    clearAllSessionUserCache();
    expect(await getCurrentDbUser()).toBeNull();
    jar.set("session", otherDevice);
    expect(await currentUserId()).toBe(ADMIN_ID);
    expect(await getCurrentDbUser()).not.toHaveProperty("revokedSessions");
  });

  it("writes nothing for a forged token", async () => {
    await logoutWith("forged.token");
    expect(rows.get(ADMIN_ID)).not.toHaveProperty("revokedSessions");
  });
});
