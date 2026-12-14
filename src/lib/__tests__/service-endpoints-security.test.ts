/** Cron and diagnostic endpoints: closed to anyone without the matching bearer secret. */
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jobs = vi.hoisted(() => ({
  homeStats: vi.fn(async () => undefined),
  alumniSnapshot: vi.fn(async () => ({})),
  alumniAutomation: vi.fn(async () => ({})),
  alumniReputation: vi.fn(async () => ({ updated: 0 })),
  competitionLock: vi.fn(async () => ({ ran: false, reason: "test" })),
  drBackup: vi.fn(async () => ({ recordId: "r", statusUrl: "u" })),
  executive: vi.fn(async () => []),
}));
const connect = vi.hoisted(() => vi.fn(async () => undefined));
const timingSafeSpy = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("crypto", async (importOriginal) => {
  const real = await importOriginal<typeof import("crypto")>();
  const timingSafeEqual = (a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView) => {
    timingSafeSpy();
    return real.timingSafeEqual(a, b);
  };
  return { ...real, default: { ...real, timingSafeEqual }, timingSafeEqual };
});
vi.mock("@/lib/mongodb", () => ({ default: connect, pingMongo: vi.fn(async () => true) }));
vi.mock("@/lib/home-stats-service", () => ({ updateHomeStats: jobs.homeStats }));
vi.mock("@/lib/alumni/analytics/snapshot-engine", () => ({
  upsertAlumniAnalyticsSnapshot: jobs.alumniSnapshot,
}));
vi.mock("@/lib/alumni/automation/run-scheduled-scan", () => ({
  runAlumniAutomationCycle: jobs.alumniAutomation,
}));
vi.mock("@/lib/alumni/reputation-graph/recompute", () => ({
  batchRecomputeAlumniReputation: jobs.alumniReputation,
}));
vi.mock("@/lib/resilience/cron-lock", () => ({ withCronLock: jobs.competitionLock }));
vi.mock("@/lib/competition/analytics/snapshot-engine", () => ({
  upsertCompetitionAnalyticsSnapshot: vi.fn(),
}));
vi.mock("@/lib/competition/analytics/trend-persistence", () => ({
  rebuildCompetitionTrendHistory: vi.fn(),
}));
vi.mock("@/lib/competition/ops/snapshot-integrity", () => ({
  verifyCompetitionSnapshotIntegrity: vi.fn(),
}));
vi.mock("@/lib/disaster-recovery/dr-backup-job", () => ({
  startDisasterRecoveryBackupJob: jobs.drBackup,
}));
vi.mock("@/lib/backup/backup-audit", () => ({
  auditActorFromUser: () => ({}),
  logBackupAuditEvent: vi.fn(async () => undefined),
}));
vi.mock("@/models/User", () => ({ default: { findById: vi.fn(async () => ({})) } }));
vi.mock("@/lib/analytics/server/analytics-snapshot-orchestrator", () => ({
  runExecutiveSnapshotBatch: jobs.executive,
}));

import { GET as authHealth } from "@/app/api/debug/auth-health/route";
import { GET as dbHealth } from "@/app/api/debug/db-health/route";
import { GET as debugEmail } from "@/app/api/debug/email/route";

const SECRET = "test-only-secret-0123456789abcdef0123";
const CRON_DIR = path.resolve(__dirname, "../../app/api/cron");
const CRON_JOBS: Record<string, ReturnType<typeof vi.fn>> = {
  "alumni-analytics-snapshots": jobs.alumniSnapshot,
  "alumni-automation": jobs.alumniAutomation,
  "alumni-reputation": jobs.alumniReputation,
  "competition-analytics-snapshots": jobs.competitionLock,
  "disaster-recovery-backup": jobs.drBackup,
  "executive-analytics-snapshots": jobs.executive,
  "home-stats": jobs.homeStats,
};

type Handler = (request: NextRequest) => Promise<Response>;

const loadCron = async (name: string) =>
  ((await import(/* @vite-ignore */ path.join(CRON_DIR, name, "route.ts"))) as Record<string, unknown>);

const request = (authorization?: string) =>
  new NextRequest("http://localhost/api/test", {
    headers: authorization === undefined ? {} : { authorization },
  });

const rejectedHeaders: [string, string | undefined][] = [
  ["no header", undefined],
  ["empty header", ""],
  ["bare secret", SECRET],
  ["wrong scheme", `Basic ${SECRET}`],
  ["empty bearer", "Bearer "],
  ["wrong secret", `Bearer ${SECRET.slice(0, -1)}x`],
  ["prefix of the secret", `Bearer ${SECRET.slice(0, -1)}`],
  ["secret with suffix", `Bearer ${SECRET}x`],
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.stubEnv("SYSTEM_ADMIN_USER_ID", "64b000000000000000000001");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cron endpoints", () => {
  it("are all listed here, so a new one cannot go untested", () => {
    expect(readdirSync(CRON_DIR).sort()).toEqual(Object.keys(CRON_JOBS).sort());
  });

  it("all use the shared guard and read the secret nowhere else", () => {
    for (const name of Object.keys(CRON_JOBS)) {
      const source = readFileSync(path.join(CRON_DIR, name, "route.ts"), "utf8");
      expect(source, name).toContain("rejectUnauthorizedCron(request)");
      expect(source, name).not.toContain("process.env.CRON_SECRET");
    }
  });

  describe.each(Object.keys(CRON_JOBS))("%s", (name) => {
    const call = async (authorization?: string) => {
      const route = await loadCron(name);
      expect(Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE)$/.test(k))).toEqual(["GET"]);
      return (route.GET as Handler)(request(authorization));
    };
    const expectRejected = async (authorization?: string) => {
      const response = await call(authorization);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Unauthorized" });
      expect(CRON_JOBS[name]).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
    };

    it.each([["unset", ""], ["blank", "   "], ["too short", "short-secret"]])(
      "rejects everyone when CRON_SECRET is %s",
      async (_label, value) => {
        vi.stubEnv("CRON_SECRET", value);
        await expectRejected(`Bearer ${value.trim()}`);
        await expectRejected(`Bearer ${SECRET}`);
        await expectRejected(undefined);
      }
    );

    it.each(rejectedHeaders)("rejects %s", async (_label, header) => {
      vi.stubEnv("CRON_SECRET", SECRET);
      await expectRejected(header);
    });

    it("runs the job for the correct secret, compared in constant time", async () => {
      vi.stubEnv("CRON_SECRET", SECRET);
      const response = await call(`Bearer ${SECRET}`);
      expect(response.status).toBeLessThan(300);
      expect(CRON_JOBS[name]).toHaveBeenCalled();
      expect(timingSafeSpy).toHaveBeenCalled();
    });
  });
});

describe.each([
  ["auth-health", authHealth as Handler],
  ["db-health", dbHealth as Handler],
])("debug/%s", (_name, handler) => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MONGODB_URI", "mongodb+srv://dbuser:dbpass@cluster.example.test/secretdb");
    vi.stubEnv("NEXTAUTH_SECRET", "another-test-only-value-0123456789abcdef");
    vi.stubEnv("NEXTAUTH_URL", "https://internal.example.test");
  });

  it.each([["unset", ""], ["too short", "short"]])(
    "is hidden from everyone when AUTH_HEALTH_TOKEN is %s",
    async (_label, value) => {
      vi.stubEnv("AUTH_HEALTH_TOKEN", value);
      for (const header of [undefined, `Bearer ${value}`, `Bearer ${SECRET}`]) {
        const response = await handler(request(header));
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: "Not found" });
      }
      expect(connect).not.toHaveBeenCalled();
    }
  );

  it.each(rejectedHeaders)("answers 404 for %s", async (_label, header) => {
    vi.stubEnv("AUTH_HEALTH_TOKEN", SECRET);
    expect((await handler(request(header))).status).toBe(404);
    expect(connect).not.toHaveBeenCalled();
  });

  it("serves status flags, and no values, to the token holder", async () => {
    vi.stubEnv("AUTH_HEALTH_TOKEN", SECRET);
    const response = await handler(request(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    for (const key of ["host", "dbName", "nextAuthUrl"]) expect(body).not.toHaveProperty(key);
    expect(JSON.stringify(body)).not.toMatch(/example\.test|dbuser|dbpass|secretdb|test-only/);
  });
});

describe("guarded routes", () => {
  it("are never prerendered at build time", () => {
    const files = [
      ...Object.keys(CRON_JOBS).map((name) => path.join(CRON_DIR, name, "route.ts")),
      ...["auth-health", "db-health"].map((n) => path.join(CRON_DIR, "../debug", n, "route.ts")),
    ];
    for (const file of files) {
      expect(readFileSync(file, "utf8"), file).toContain('export const dynamic = "force-dynamic"');
    }
  });
});

describe("debug/email (unchanged)", () => {
  it("stays hidden in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_HEALTH_TOKEN", SECRET);
    expect((await debugEmail(request(`Bearer ${SECRET}`))).status).toBe(404);
  });
});
