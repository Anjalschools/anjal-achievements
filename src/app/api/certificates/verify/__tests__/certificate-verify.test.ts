/**
 * GET /api/certificates/verify/[id] is anonymous and a successful answer names a student.
 * The printed CERT-2026-XXXXXX number (6 hex characters) is not a public lookup key; QR tokens
 * and certificate UUIDs are.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "a1".repeat(24);
const OLD_TOKEN = "b2".repeat(24);
const UUID = "11111111-2222-4333-8444-555555555555";
const PRINTED = "CERT-2026-111111";

const db = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  findOne: 0,
  find: 0,
  connect: 0,
}));

vi.mock("@/lib/mongodb", () => ({
  default: vi.fn(async () => {
    db.connect++;
  }),
}));
vi.mock("@/models/Achievement", () => {
  const chain = (value: unknown) => {
    const q = { select: () => q, sort: () => q, limit: () => q, lean: async () => value };
    return q;
  };
  return {
    default: {
      findOne: (query: { $or?: unknown[]; certificateId?: string }) => {
        db.findOne++;
        const row = db.row;
        if (query.certificateId !== undefined) {
          return chain(row?.certificateId === query.certificateId ? row : null);
        }
        const token = (query.$or?.[0] as { certificateVerificationToken: string })
          .certificateVerificationToken;
        const old = (row?.certificateSupersededTokens as string[] | undefined) ?? [];
        return chain(row && (row.certificateVerificationToken === token || old.includes(token)) ? row : null);
      },
      // Only the printed-number search used find(); nothing may call it any more.
      find: () => {
        db.find++;
        return chain(db.row ? [db.row] : []);
      },
    },
  };
});
vi.mock("@/models/User", () => ({
  default: {
    findById: () => ({
      select: () => ({
        lean: async () => ({
          _id: "64b0000000000000000000bb",
          fullNameAr: "طالب تجريبي",
          email: "private@example.test",
          nationalId: "0000000000",
        }),
      }),
    }),
  },
}));

import { GET } from "../[id]/route";
import { lookupAchievementForCertificateVerification } from "@/lib/certificate-verify-lookup";

const call = (id: string, headers: Record<string, string> = {}) =>
  GET(
    new NextRequest(`http://localhost/api/certificates/verify/${encodeURIComponent(id)}?locale=en`, {
      headers,
    }),
    { params: { id } }
  );
const answer = async (id: string) => (await (await call(id)).json()) as Record<string, unknown>;
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const PUBLIC_FIELDS = [
  "valid", "studentNameAr", "studentNameEn", "gradeAr", "gradeEn", "achievementTitleAr",
  "achievementTitleEn", "resultAr", "resultEn", "levelAr", "levelEn", "dateAr", "dateEn",
  "school", "schoolAr", "certificateId", "certificateStatus",
].sort();

beforeEach(() => {
  Object.assign(db, { findOne: 0, find: 0, connect: 0 });
  db.row = {
    _id: "64b0000000000000000000aa",
    userId: "64b0000000000000000000bb",
    status: "approved",
    certificateIssued: true,
    certificateId: UUID,
    certificateVerificationToken: TOKEN,
    certificateSupersededTokens: [OLD_TOKEN],
    nameAr: "إنجاز",
  };
});

describe("the printed number is not a public lookup key", () => {
  it.each([PRINTED, "cert-2026-abcdef", "CERT 2026 111111", " CERT2026111111 "])(
    "refuses %j, whether or not the certificate exists, without any query",
    async (id) => {
      const body = await answer(id);
      expect(body).toMatchObject({ valid: false, code: "printed_number_unavailable" });
      expect(JSON.stringify(body)).not.toMatch(/طالب|64b0|studentName/);
      expect(db).toMatchObject({ findOne: 0, find: 0, connect: 0 });
    }
  );

  it("gives the identical answer for a number that exists and one that does not", async () => {
    expect(await answer(PRINTED)).toEqual(await answer("CERT-2026-ffffff"));
  });

  it("is refused in the lookup helper itself, not only in the route", async () => {
    expect(await lookupAchievementForCertificateVerification(PRINTED)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(db).toMatchObject({ findOne: 0, find: 0 });
  });

  it("never reaches a prefix search, even for a longer input that starts like a number", async () => {
    for (const id of ["CERT-2026-111111x", "CERT-2026-1111111", "111111"]) await call(id);
    expect(db.find).toBe(0);
  });
});

describe("links of certificates issued earlier keep working", () => {
  it.each([["QR token", TOKEN], ["certificate UUID", UUID]])(
    "verifies a valid certificate by %s and returns only certificate fields",
    async (_label, id) => {
      const body = await answer(id);
      expect(body.valid).toBe(true);
      expect(body.studentNameAr).toBe("طالب تجريبي");
      expect(Object.keys(body).sort()).toEqual(PUBLIC_FIELDS);
      expect(JSON.stringify(body)).not.toMatch(/64b0|private@|0000000000|a1a1a1|2222-4333/);
    }
  );

  it("still reports a replaced link as superseded", async () => {
    expect(await answer(OLD_TOKEN)).toMatchObject({ valid: false, code: "superseded" });
  });

  it("the legacy /certificates/verify/[id] page is the same page", () => {
    expect(read("src/app/certificates/verify/[id]/page.tsx")).toContain('from "@/app/verify/[id]/page"');
  });

  it("the QR page reads the token straight from the database and never calls this API", () => {
    const page = read("src/app/verify/certificate/[token]/page.tsx");
    expect(page).toContain("certificateVerificationToken: token");
    expect(page).not.toMatch(/api\/certificates\/verify|isCertificateDisplayId/);
  });
});

describe("certificates that are not approved or were revoked disclose nothing", () => {
  it.each([
    ["pending", { status: "pending" }],
    ["awaiting re-review", { pendingReReview: true }],
    ["not issued", { certificateIssued: false }],
  ])("a %s certificate looks like an unknown one, by token and by UUID", async (_label, patch) => {
    const unknown = await answer("f".repeat(48));
    Object.assign(db.row!, patch);
    for (const id of [TOKEN, UUID]) {
      const body = await answer(id);
      expect(body).toMatchObject({ valid: false, code: "not_found" });
      expect(body).toEqual(unknown);
    }
  });

  it("a revoked certificate shows its holder only that it was revoked", async () => {
    db.row!.certificateRevokedAt = new Date();
    for (const id of [TOKEN, UUID]) {
      const body = await answer(id);
      expect(body).toMatchObject({ valid: false, code: "revoked" });
      expect(Object.keys(body).sort()).toEqual(["code", "message", "valid"]);
    }
  });

  it("a revoked certificate cannot be found by its printed number", async () => {
    db.row!.certificateRevokedAt = new Date();
    expect(await answer(PRINTED)).toMatchObject({ code: "printed_number_unavailable" });
  });
});

describe("nobody else can make a valid verification fail", () => {
  it("keeps no counters and reads no client header", () => {
    const route = read("src/app/api/certificates/verify/[id]/route.ts");
    const lookup = read("src/lib/certificate-verify-lookup.ts");
    for (const source of [route, lookup]) {
      expect(source).not.toMatch(/rate-limit|RateLimit|getClientIp|headers\.get|x-forwarded|x-real-ip|cf-connecting/i);
    }
  });

  it("answers a valid link after a burst of hostile traffic", async () => {
    const hostile = Array.from({ length: 300 }, (_v, i) =>
      call(i % 2 ? PRINTED : "f".repeat(48), { "x-forwarded-for": `10.0.${i % 250}.1`, "x-real-ip": "10.9.9.9" })
    );
    await Promise.all(hostile);
    expect((await call(TOKEN, { "x-forwarded-for": "10.0.0.1" })).status).toBe(200);
    expect(await answer(UUID)).toMatchObject({ valid: true });
  });
});

describe("malformed input", () => {
  it.each([[""], ["x".repeat(201)]])("rejects %j before any lookup", async (id) => {
    expect((await call(id)).status).toBe(400);
    expect(db).toMatchObject({ findOne: 0, find: 0, connect: 0 });
  });

  it.each([["short"], ["../../etc/passwd"], ['{"$ne":null}']])("treats %j as unknown", async (id) => {
    expect(await answer(id)).toMatchObject({ valid: false, code: "not_found" });
  });
});
