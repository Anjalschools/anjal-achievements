/** GET /api/training-certificates/[id] is anonymous: it may show certificate facts and nothing else. */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "a1".repeat(24);
const CERT_UUID = "11111111-2222-4333-8444-555555555555";
const ACHIEVEMENT_ID = "64b0000000000000000000aa";
const STUDENT_ID = "64b0000000000000000000bb";

const db = vi.hoisted(() => ({
  achievement: null as Record<string, unknown> | null,
  queries: [] as Record<string, unknown>[],
}));

const chain = (row: unknown) => ({ select: () => ({ lean: async () => row }) });

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/models/Achievement", () => ({
  default: {
    findOne: (query: { achievementType: string; $or: Record<string, string>[] }) => {
      db.queries.push(query);
      const row = db.achievement;
      const hit =
        row &&
        row.achievementType === query.achievementType &&
        query.$or.some((c) => Object.entries(c).every(([k, v]) => row[k] === v));
      return chain(hit ? row : null);
    },
  },
}));
vi.mock("@/models/TrainingCompletionRecord", () => ({
  default: {
    findOne: () =>
      chain({
        organizationName: "Test Org",
        volunteerHours: 20,
        trainingStartDate: new Date("2026-06-01T00:00:00Z"),
        trainingEndDate: new Date("2026-06-20T00:00:00Z"),
        academicYear: "2026",
        studentId: STUDENT_ID,
        studentReflection: "private reflection",
      }),
  },
}));
vi.mock("@/models/StudentTrainingApplication", () => ({ default: {} }));
vi.mock("@/models/TrainingOpportunity", () => ({ default: {} }));

import { GET } from "@/app/api/training-certificates/[id]/route";
import { UI_CATEGORY_SUMMER_TRAINING } from "@/constants/achievement-special-categories";
import { PUBLIC_READ_MAX_REQUESTS } from "@/lib/rate-limit";

let caller = 0;
const get = (id: string, ip = `10.0.0.${++caller}`) =>
  GET(
    new NextRequest(`http://localhost/api/training-certificates/${encodeURIComponent(id)}`, {
      headers: { "x-forwarded-for": ip },
    }),
    { params: { id } }
  );

beforeEach(() => {
  db.queries = [];
  db.achievement = {
    _id: ACHIEVEMENT_ID,
    userId: STUDENT_ID,
    achievementType: UI_CATEGORY_SUMMER_TRAINING,
    status: "approved",
    certificateIssued: true,
    certificateId: CERT_UUID,
    certificateVerificationToken: TOKEN,
    certificateSnapshot: { studentNameAr: "private name", gradeAr: "private grade" },
    organization: "Test Org",
    achievementYear: 2026,
  };
});

describe("public training certificate", () => {
  it.each([["verification token", TOKEN], ["certificate UUID", CERT_UUID]])(
    "verifies a valid certificate by %s",
    async (_label, id) => {
      const response = await get(id);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ok: true,
        item: {
          certificateType: "Training Certificate",
          certificateIssued: true,
          certificateDisplayId: "CERT-2026-111111",
          organizationName: "Test Org",
          volunteerHours: 20,
          trainingStartDate: "2026-06-01T00:00:00.000Z",
          trainingEndDate: "2026-06-20T00:00:00.000Z",
          academicYear: "2026",
          status: "approved",
        },
      });
    }
  );

  it("never returns database ids, the token or private fields", async () => {
    const body = await (await get(TOKEN)).text();
    for (const secret of [TOKEN, CERT_UUID, ACHIEVEMENT_ID, STUDENT_ID, "private"]) {
      expect(body).not.toContain(secret);
    }
  });

  it("does not look certificates up by database id", async () => {
    expect((await get(ACHIEVEMENT_ID)).status).toBe(404);
    expect(JSON.stringify(db.queries)).not.toContain('"_id"');
  });

  it.each([
    ["revoked", { certificateRevokedAt: new Date() }],
    ["awaiting re-review", { pendingReReview: true }],
    ["not approved", { status: "pending" }],
    ["not issued", { certificateIssued: false }],
    ["another achievement type", { achievementType: "program" }],
  ])("answers a certificate that is %s exactly like an unknown one", async (_label, patch) => {
    Object.assign(db.achievement!, patch);
    const response = await get(TOKEN);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Training certificate not found" });
  });

  it.each([[""], ["1"], ["short-id"], ["../../etc/passwd"], ["a".repeat(129)], ['{"$ne":null}aaaaaaaa']])(
    "rejects the invalid id %j without querying",
    async (id) => {
      expect((await get(id)).status).toBe(404);
      expect(db.queries).toHaveLength(0);
    }
  );

  it("rate limits repeated requests from one address", async () => {
    for (let i = 0; i < PUBLIC_READ_MAX_REQUESTS; i++) {
      expect((await get(TOKEN, "203.0.113.9")).status).toBe(200);
    }
    expect((await get(TOKEN, "203.0.113.9")).status).toBe(429);
  });
});
