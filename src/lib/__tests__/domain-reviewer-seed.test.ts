import crypto from "crypto";
import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildReviewerAccountSpecs,
  INITIAL_PASSWORD_ENV,
  InitialPasswordError,
  isLocalMongoUri,
  seedDomainReviewers,
  validateInitialPassword,
  type ReviewerSeedStore,
} from "@/lib/domain-reviewer-seed";
import { domainsForReviewerRole } from "@/lib/achievement-review-domains";

const memoryStore = () => {
  const users: Record<string, unknown>[] = [];
  const store: ReviewerSeedStore = {
    findConflicting: async (s) =>
      users.filter((u) => u.username === s.username || u.email === s.email || u.studentId === s.studentId) as never,
    create: async (d) => {
      users.push({ _id: users.length + 1, ...d });
    },
    update: async (id, set) => {
      Object.assign(users.find((u) => u._id === id)!, set);
    },
  };
  return { users, store };
};
const fastHash = (p: string) => bcrypt.hash(p, 4);
// Throwaway value generated per test run — never a real credential, never committed as a literal.
const PW = `Zz9!${crypto.randomBytes(9).toString("hex")}`;
const seed = (store: ReviewerSeedStore, o: { repair?: boolean; initialPassword?: string } = {}) =>
  seedDomainReviewers(store, fastHash, { initialPassword: PW, ...o });

describe("domain reviewer seed", () => {
  it("provisions all eight supervisor accounts with the agreed usernames, active, forced password change", async () => {
    const { users, store } = memoryStore();
    const res = await seed(store);
    expect(res.map((r) => r.outcome)).toEqual(Array(8).fill("created"));
    expect(users.map((u) => u.username).sort()).toEqual(
      ["supervisor.culture", "supervisor.english", "supervisor.math", "supervisor.science", "supervisor.sports", "supervisor.studentGuidance", "supervisor.talent", "supervisor.technical"]
    );
    const roleByName = Object.fromEntries(users.map((u) => [u.username, u.role]));
    expect(roleByName).toEqual({
      "supervisor.sports": "sportsReviewer",
      "supervisor.science": "scienceReviewer",
      "supervisor.culture": "culturalArabicReviewer",
      "supervisor.english": "englishReviewer",
      "supervisor.technical": "technicalReviewer",
      "supervisor.math": "mathReviewer",
      "supervisor.talent": "talentReviewer",
      "supervisor.studentGuidance": "studentGuidanceReviewer",
    });
    for (const u of users) {
      expect(domainsForReviewerRole(u.role).length).toBeGreaterThan(0);
      expect(u.status).toBe("active");
      expect(u.mustChangePassword).toBe(true);
    }
    expect(new Set(users.map((u) => u.studentId)).size).toBe(8);
  });

  it("hashes the shared initial password (bcrypt) and never exposes it in results, rows or logs", async () => {
    const logs: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")))
    );
    try {
      const { users, store } = memoryStore();
      const res = await seed(store);
      for (const u of users) {
        expect(String(u.passwordHash).startsWith("$2")).toBe(true);
        expect(u.passwordHash).not.toBe(PW);
        expect(await bcrypt.compare(PW, String(u.passwordHash))).toBe(true);
        expect(JSON.stringify(u)).not.toContain(PW);
      }
      // distinct salts: the eight hashes differ even though the password is shared
      expect(new Set(users.map((u) => u.passwordHash)).size).toBe(8);
      expect(JSON.stringify(res)).not.toContain(PW);
      expect(res.every((r) => !("temporaryPassword" in r))).toBe(true);
      expect(logs.join("\n")).not.toContain(PW);
    } finally {
      spies.forEach((sp) => sp.mockRestore());
    }
  });

  it("is re-runnable: no duplicates, no password reset, no new passwords revealed", async () => {
    const { users, store } = memoryStore();
    await seed(store);
    const hashes = users.map((u) => u.passwordHash);
    const again = await seed(store, { initialPassword: `Qq8#${crypto.randomBytes(9).toString("hex")}` });
    expect(again.every((r) => r.outcome === "exists_ok")).toBe(true);
    expect(users).toHaveLength(8);
    expect(users.map((u) => u.passwordHash)).toEqual(hashes);
  });

  describe("initial password from the environment only", () => {
    const saved = process.env[INITIAL_PASSWORD_ENV];
    afterEach(() => {
      if (saved === undefined) delete process.env[INITIAL_PASSWORD_ENV];
      else process.env[INITIAL_PASSWORD_ENV] = saved;
    });

    it("missing → provisioning stops before touching the store (no fallback, nothing generated)", async () => {
      delete process.env[INITIAL_PASSWORD_ENV];
      const { users, store } = memoryStore();
      const spy = vi.spyOn(store, "findConflicting");
      await expect(seed(store, { initialPassword: process.env[INITIAL_PASSWORD_ENV] })).rejects.toBeInstanceOf(InitialPasswordError);
      expect(spy).not.toHaveBeenCalled();
      expect(users).toHaveLength(0);
    });

    it.each([
      ["too short", "Ab1!xyz"],
      ["no uppercase", "abcdefgh1234!!"],
      ["no digit", "Abcdefghijkl!!"],
      ["no symbol", "Abcdefgh123456"],
      ["whitespace", "Abcd efgh 123!!"],
      ["empty", ""],
    ])("weak password (%s) stops provisioning and the error never contains the value", async (_n, weak) => {
      process.env[INITIAL_PASSWORD_ENV] = weak;
      const { users, store } = memoryStore();
      const err = await seed(store, { initialPassword: process.env[INITIAL_PASSWORD_ENV] }).catch((e) => e as Error);
      expect(err).toBeInstanceOf(InitialPasswordError);
      if (weak) expect((err as Error).message).not.toContain(weak);
      expect(users).toHaveLength(0);
    });

    it("a throwaway value injected into process.env is accepted and hashed", async () => {
      process.env[INITIAL_PASSWORD_ENV] = PW;
      expect(validateInitialPassword(process.env[INITIAL_PASSWORD_ENV])).toEqual({ ok: true });
      const { users, store } = memoryStore();
      await seed(store, { initialPassword: process.env[INITIAL_PASSWORD_ENV] });
      expect(users).toHaveLength(8);
    });

    it("the source tree hard-codes no password: the seed files only reference the env variable", async () => {
      const { readFileSync } = await import("node:fs");
      for (const f of ["src/lib/domain-reviewer-seed.ts", "scripts/seed-domain-reviewers.ts"]) {
        const src = readFileSync(f, "utf8");
        expect(src).toContain(INITIAL_PASSWORD_ENV);
        expect(src).not.toMatch(/password\s*[:=]\s*["'`][^"'`]{6,}["'`]/i);
        expect(src).not.toMatch(/console\.[a-z]+\([^)]*(initialPassword|process\.env\[INITIAL_PASSWORD_ENV\])/);
      }
    });
  });

  const spec0 = buildReviewerAccountSpecs()[0];
  const legacy = (over: Record<string, unknown>) => ({
    _id: 99,
    username: "legacy",
    email: "legacy@example.com",
    studentId: "1111111111",
    role: "student",
    status: "active",
    passwordHash: "LEGACY_HASH",
    mustChangePassword: false,
    ...over,
  });

  it.each([
    ["username", { username: spec0.username }],
    ["email", { email: spec0.email }],
    ["studentId", { studentId: spec0.studentId }],
  ])("existing account matching only %s (different role) → conflict, nothing changed", async (_n, over) => {
    const { users, store } = memoryStore();
    const row = legacy(over);
    users.push(row);
    const snapshot = JSON.stringify(row);
    const res = await seed(store, { repair: true });
    expect(res[0].outcome).toBe("conflict");
    expect(JSON.stringify(users[0])).toBe(snapshot);
    expect(users.filter((u) => u.role === spec0.role)).toHaveLength(0);
  });

  it("legacy account owning all three identifiers with a non-reviewer role is never elevated (even with --repair)", async () => {
    for (const role of ["student", "admin", "teacher", "supervisor"]) {
      const { users, store } = memoryStore();
      const row = legacy({ username: spec0.username, email: spec0.email, studentId: spec0.studentId, role });
      users.push(row);
      const snapshot = JSON.stringify(row);
      const res = await seed(store, { repair: true });
      expect(res[0].outcome, role).toBe("conflict");
      expect(JSON.stringify(users[0]), role).toBe(snapshot);
    }
  });

  it("identifiers split across two accounts → conflict, nothing changed", async () => {
    const { users, store } = memoryStore();
    users.push(legacy({ _id: 1, username: spec0.username, email: "a@x.com", studentId: "1" }));
    users.push(legacy({ _id: 2, username: "b", email: spec0.email, studentId: spec0.studentId }));
    const before = JSON.stringify(users.slice(0, 2));
    const res = await seed(store, { repair: true });
    expect(res[0].outcome).toBe("conflict");
    expect(JSON.stringify(users.slice(0, 2))).toBe(before); // the other accounts are NOT created either (all-or-nothing)
    expect(users.filter((u) => u.role === spec0.role)).toHaveLength(0);
  });

  it("drifted reviewer account: reported as needs_repair, untouched, without --repair", async () => {
    const { users, store } = memoryStore();
    await seed(store);
    users[0].role = "englishReviewer"; // another reviewer role, same three identifiers
    users[1].status = "inactive";
    const before = JSON.stringify(users);
    const res = await seed(store);
    expect(res.map((r) => r.outcome)).toEqual(["needs_repair", "needs_repair", "exists_ok", "exists_ok", "exists_ok", "exists_ok", "exists_ok", "exists_ok"]);
    expect(JSON.stringify(users)).toBe(before);
  });

  it("explicit --repair on a provable reviewer account fixes role/status, forces password change, keeps the hash", async () => {
    const { users, store } = memoryStore();
    await seed(store);
    const hash = users[0].passwordHash;
    users[0].role = "englishReviewer";
    users[0].status = "inactive";
    users[0].mustChangePassword = false;
    const res = await seed(store, { repair: true });
    expect(res[0].outcome).toBe("exists_repaired");
    expect(users[0]).toMatchObject({ role: spec0.role, status: "active", mustChangePassword: true });
    expect(users[0].passwordHash).toBe(hash);
  });

  it("passwords of existing accounts are never changed across any outcome", async () => {
    const { users, store } = memoryStore();
    await seed(store);
    users.push(legacy({ username: "other" }));
    users[1].role = "student"; // would-be hijack of reviewer #2 (all three identifiers match)
    const hashes = users.map((u) => u.passwordHash);
    await seed(store);
    await seed(store, { repair: true });
    expect(users.map((u) => u.passwordHash)).toEqual(hashes);
  });

  it("local-uri guard works", () => {
    expect(isLocalMongoUri("mongodb://127.0.0.1:27017/x")).toBe(true);
    expect(isLocalMongoUri("mongodb://localhost/x")).toBe(true);
    expect(isLocalMongoUri("mongodb+srv://u:p@cluster0.example.mongodb.net/x")).toBe(false);
    expect(isLocalMongoUri("mongodb://localhost,evil.example.com/x")).toBe(false);
  });
});


describe("all-or-nothing creation (no partial runs)", () => {
  const generic = (over: Record<string, unknown> = {}) => ({
    _id: 900, username: "supervisor", email: "supervisor@anjal.local", studentId: "1000000001",
    role: "supervisor", status: "active", passwordHash: "$2a$10$existingGenericSupervisorHashValue", ...over,
  });
  /** In-memory store whose transaction snapshots the data and rolls it back on error. */
  const txStore = (failOnCreate?: number) => {
    const m = memoryStore();
    let creates = 0;
    const calls = { transactions: 0 };
    const base = m.store;
    const store: ReviewerSeedStore = {
      ...base,
      create: async (d) => {
        creates += 1;
        if (failOnCreate && creates === failOnCreate) throw new Error("simulated failure in the middle of the run");
        await base.create(d);
      },
      transaction: async (work) => {
        calls.transactions += 1;
        const snapshot = JSON.stringify(m.users);
        try {
          return await work(store);
        } catch (e) {
          m.users.splice(0, m.users.length, ...JSON.parse(snapshot));
          throw e;
        }
      },
    };
    return { ...m, store, calls };
  };

  it("a clean database gets exactly the eight accounts, in ONE transaction, all with mustChangePassword", async () => {
    const { users, store, calls } = txStore();
    users.push(generic());
    const res = await seed(store);
    expect(res.map((r) => r.outcome)).toEqual(Array(8).fill("created"));
    expect(calls.transactions).toBe(1);
    expect(users).toHaveLength(9);
    expect(users.filter((u) => u.username !== "supervisor").every((u) => u.mustChangePassword === true)).toBe(true);
  });

  it("the existing generic supervisor is untouched: same hash, role, status, identifiers (also with --repair)", async () => {
    const { users, store } = txStore();
    const g = generic();
    users.push(g);
    const snapshot = JSON.stringify(g);
    await seed(store, { repair: true });
    expect(JSON.stringify(users.find((u) => u._id === 900))).toBe(snapshot);
  });

  it("ONE conflicting target aborts the whole run: nothing is created for ANY account", async () => {
    const { users, store, calls } = txStore();
    users.push(generic());
    users.push({ _id: 901, username: "supervisor.math", email: "someone@x.com", studentId: "55", role: "student", status: "active" });
    const before = JSON.stringify(users);
    const res = await seed(store, { repair: true });
    expect(JSON.stringify(users)).toBe(before);
    expect(calls.transactions).toBe(0); // not even a transaction was opened
    expect(res.filter((r) => r.outcome === "conflict").map((r) => r.username)).toEqual(["supervisor.math"]);
    expect(res.filter((r) => r.outcome === "aborted")).toHaveLength(7);
    expect(res).toHaveLength(8);
    expect(res.some((r) => r.outcome === "created")).toBe(false);
  });

  it("a generic supervisor that owns a target identifier is a conflict that aborts everything", async () => {
    const { users, store } = txStore();
    users.push(generic({ studentId: "9000000014" }));
    const res = await seed(store);
    expect(res.some((r) => r.outcome === "conflict")).toBe(true);
    expect(users).toHaveLength(1);
  });

  it("a failure in the MIDDLE of the writes rolls every account back (all or nothing)", async () => {
    const { users, store } = txStore(4);
    users.push(generic());
    const before = JSON.stringify(users);
    await expect(seed(store)).rejects.toThrow(/simulated failure/);
    expect(JSON.stringify(users)).toBe(before);
    expect(users).toHaveLength(1);
  });

  it("re-running after success is a no-op (exists_ok ×8, no new transaction writes, no duplicates, no password change)", async () => {
    const { users, store } = txStore();
    await seed(store);
    const before = JSON.stringify(users);
    const res = await seed(store);
    expect(res.map((r) => r.outcome)).toEqual(Array(8).fill("exists_ok"));
    expect(JSON.stringify(users)).toBe(before);
  });

  it("a missing or weak password stops the run before anything is read or written", async () => {
    const { users, store } = txStore();
    const spy = vi.spyOn(store, "findConflicting");
    await expect(seedDomainReviewers(store, fastHash, {})).rejects.toBeInstanceOf(InitialPasswordError);
    await expect(seedDomainReviewers(store, fastHash, { initialPassword: "weak" })).rejects.toBeInstanceOf(InitialPasswordError);
    expect(spy).not.toHaveBeenCalled();
    expect(users).toHaveLength(0);
  });

  it("results never contain the password or a hash", async () => {
    const { store } = txStore();
    const res = await seed(store);
    expect(JSON.stringify(res)).not.toMatch(new RegExp(`${PW.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|\\$2[aby]\\$`));
  });
});
