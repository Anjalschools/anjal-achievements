/** Route- and middleware-level checks: no API handler may rely on anything but a signed session. */
import { readdirSync, readFileSync } from "fs";
import path from "path";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const rows = new Map<string, Record<string, unknown>>();

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/mongodb", () => ({
  default: vi.fn(),
  logDbReadyState: vi.fn(),
  pingMongo: vi.fn(async () => true),
}));
vi.mock("@/models/PlatformSettings", () => ({
  default: { findOne: () => ({ lean: async () => null }) },
}));
vi.mock("@/models/User", () => {
  const query = (row: Record<string, unknown> | undefined) => ({
    select: () => ({ lean: async () => (row ? { ...row } : null) }),
  });
  return { default: { findById: (id: string) => query(rows.get(id)) } };
});

import { middleware } from "@/middleware";
import { createSessionToken } from "@/lib/session-token";

const ADMIN_ID = "64b000000000000000000001";
const STUDENT_ID = "64b000000000000000000002";
const SRC = path.resolve(__dirname, "../..");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "__tests__" ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]
  );

type Handler = (request: NextRequest, context: { params: unknown }) => Promise<Response>;

/** Every handler in these API areas requires a signed-in user. */
const PROTECTED_AREAS = [
  "achievements",
  "admin",
  "user",
  "institution",
  "notifications",
  "uploads",
  "search",
  "letter-requests",
];
const PUBLIC_ROUTE_FILES = ["achievements/public-featured/route.ts"];

const handlers: { label: string; area: string; method: string; run: Handler }[] = [];

beforeAll(async () => {
  const apiRoot = path.join(SRC, "app/api");
  for (const area of PROTECTED_AREAS) {
    for (const file of walk(path.join(apiRoot, area)).filter((f) => f.endsWith("route.ts"))) {
      if (PUBLIC_ROUTE_FILES.some((publicFile) => file.endsWith(publicFile))) continue;
      const routeModule = (await import(/* @vite-ignore */ file)) as Record<string, Handler | undefined>;
      const route = path.relative(apiRoot, path.dirname(file));
      for (const method of METHODS) {
        const run = routeModule[method];
        if (run) handlers.push({ label: `${method} /api/${route}`, area, method, run });
      }
    }
  }
}, 120_000);

const anyParams = new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : ADMIN_ID) });

const request = (url: string, method: string) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    ...(method === "GET" ? {} : { body: "{}", headers: { "content-type": "application/json" } }),
  });

const statuses = async (areas: string[]) => {
  const results: string[] = [];
  for (const h of handlers.filter((x) => areas.includes(x.area))) {
    const url = h.label.split(" ")[1];
    const response = await h.run(request(url, h.method), { params: anyParams });
    results.push(`${response.status} ${h.label}`);
  }
  return results;
};

const legacyCookies = () => {
  jar.set("userId", ADMIN_ID);
  jar.set("userEmail", "admin@example.test");
  jar.set("role", "admin");
};

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-only-session-secret-0123456789abcdef");
  mongoose.set("bufferCommands", false);
  for (const level of ["log", "warn", "error", "info"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  jar.clear();
  rows.clear();
  rows.set(ADMIN_ID, { _id: ADMIN_ID, role: "admin", status: "active", passwordHash: "h" });
  rows.set(STUDENT_ID, { _id: STUDENT_ID, role: "student", status: "active", passwordHash: "h" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("protected API routes", () => {
  it("refuse requests carrying only identity cookies of earlier releases", async () => {
    legacyCookies();
    const results = await statuses(PROTECTED_AREAS);
    expect(results.length).toBeGreaterThan(200);
    expect(results.filter((r) => !/^40[13] /.test(r))).toEqual([]);
  }, 120_000);

  it("do not let a signed-in student reach admin routes, whatever else is sent", async () => {
    legacyCookies();
    jar.set("session", createSessionToken(STUDENT_ID, "h"));
    const results = await statuses(["admin"]);
    // Students may read their own recommendations here; the query is pinned to their id.
    const studentScoped = "GET /api/admin/partnerships/talent-recommendations";
    expect(results.filter((r) => !/^40[13] /.test(r) && !r.endsWith(studentScoped))).toEqual([]);
  }, 120_000);
});

describe("middleware", () => {
  it("adds security headers only and grants no identity", () => {
    const incoming = request("/api/admin/users", "GET");
    incoming.cookies.set("userId", ADMIN_ID);
    const response = middleware(incoming);
    expect(response.headers.get("Content-Security-Policy")).toBeTruthy();
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});

describe("cookie access stays in one place", () => {
  const sources = walk(SRC)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ file: path.relative(SRC, f), text: readFileSync(f, "utf8") }));
  const filesMatching = (pattern: RegExp) =>
    sources.filter((s) => pattern.test(s.text)).map((s) => s.file).sort();

  it("reads request cookies only in the session helper and logout", () => {
    expect(filesMatching(/cookies\(\)|\.cookies\.get|document\.cookie|get\(["']cookie["']\)/)).toEqual([
      "app/api/auth/logout/route.ts",
      "lib/auth.ts",
    ]);
  });

  it("names the retired identity cookies only where they are expired", () => {
    expect(filesMatching(/["'](userEmail|userFullName)["']|cookies.*["']userId["']/)).toEqual([
      "lib/session-token.ts",
    ]);
  });
});
