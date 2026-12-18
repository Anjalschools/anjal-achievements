import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import {
  buildReviewerAccountSpecs,
  generateTemporaryPassword,
  isLocalMongoUri,
  seedDomainReviewers,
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

describe("domain reviewer seed", () => {
  it("creates four accounts, one per domain, active, with forced password change", async () => {
    const { users, store } = memoryStore();
    const res = await seedDomainReviewers(store, fastHash);
    expect(res.map((r) => r.outcome)).toEqual(["created", "created", "created", "created"]);
    expect(users).toHaveLength(4);
    expect(new Set(users.map((u) => u.role)).size).toBe(4);
    for (const u of users) {
      expect(domainsForReviewerRole(u.role).length).toBeGreaterThan(0);
      expect(u.status).toBe("active");
      expect(u.mustChangePassword).toBe(true);
    }
    expect(new Set(users.map((u) => u.username)).size).toBe(4);
  });

  it("generates unique strong passwords and stores only bcrypt hashes", async () => {
    const { users, store } = memoryStore();
    const res = await seedDomainReviewers(store, fastHash);
    const pws = res.map((r) => r.temporaryPassword!);
    expect(new Set(pws).size).toBe(4);
    for (const [i, pw] of pws.entries()) {
      expect(pw.length).toBeGreaterThanOrEqual(20);
      expect(/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)).toBe(true);
      const row = users[i];
      expect(row.passwordHash).not.toBe(pw);
      expect(String(row.passwordHash).startsWith("$2")).toBe(true);
      expect(await bcrypt.compare(pw, String(row.passwordHash))).toBe(true);
      expect(JSON.stringify(row)).not.toContain(pw);
    }
  });

  it("is re-runnable: no duplicates, no password reset, no new passwords revealed", async () => {
    const { users, store } = memoryStore();
    await seedDomainReviewers(store, fastHash);
    const hashes = users.map((u) => u.passwordHash);
    const again = await seedDomainReviewers(store, fastHash);
    expect(again.every((r) => r.outcome === "exists_ok" && !r.temporaryPassword)).toBe(true);
    expect(users).toHaveLength(4);
    expect(users.map((u) => u.passwordHash)).toEqual(hashes);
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
    const res = await seedDomainReviewers(store, fastHash, { repair: true });
    expect(res[0].outcome).toBe("conflict");
    expect(JSON.stringify(users[0])).toBe(snapshot);
    expect(users.filter((u) => u.role === spec0.role)).toHaveLength(0);
    expect(res[0].temporaryPassword).toBeUndefined();
  });

  it("legacy account owning all three identifiers with a non-reviewer role is never elevated (even with --repair)", async () => {
    for (const role of ["student", "admin", "teacher", "supervisor"]) {
      const { users, store } = memoryStore();
      const row = legacy({ username: spec0.username, email: spec0.email, studentId: spec0.studentId, role });
      users.push(row);
      const snapshot = JSON.stringify(row);
      const res = await seedDomainReviewers(store, fastHash, { repair: true });
      expect(res[0].outcome, role).toBe("conflict");
      expect(JSON.stringify(users[0]), role).toBe(snapshot);
    }
  });

  it("identifiers split across two accounts → conflict, nothing changed", async () => {
    const { users, store } = memoryStore();
    users.push(legacy({ _id: 1, username: spec0.username, email: "a@x.com", studentId: "1" }));
    users.push(legacy({ _id: 2, username: "b", email: spec0.email, studentId: spec0.studentId }));
    const before = JSON.stringify(users.slice(0, 2));
    const res = await seedDomainReviewers(store, fastHash, { repair: true });
    expect(res[0].outcome).toBe("conflict");
    expect(JSON.stringify(users.slice(0, 2))).toBe(before); // the other three reviewers are created normally
    expect(users.filter((u) => u.role === spec0.role)).toHaveLength(0);
  });

  it("drifted reviewer account: reported as needs_repair, untouched, without --repair", async () => {
    const { users, store } = memoryStore();
    await seedDomainReviewers(store, fastHash);
    users[0].role = "englishReviewer"; // another reviewer role, same three identifiers
    users[1].status = "inactive";
    const before = JSON.stringify(users);
    const res = await seedDomainReviewers(store, fastHash);
    expect(res.map((r) => r.outcome)).toEqual(["needs_repair", "needs_repair", "exists_ok", "exists_ok"]);
    expect(JSON.stringify(users)).toBe(before);
  });

  it("explicit --repair on a provable reviewer account fixes role/status, forces password change, keeps the hash", async () => {
    const { users, store } = memoryStore();
    await seedDomainReviewers(store, fastHash);
    const hash = users[0].passwordHash;
    users[0].role = "englishReviewer";
    users[0].status = "inactive";
    users[0].mustChangePassword = false;
    const res = await seedDomainReviewers(store, fastHash, { repair: true });
    expect(res[0].outcome).toBe("exists_repaired");
    expect(users[0]).toMatchObject({ role: spec0.role, status: "active", mustChangePassword: true });
    expect(users[0].passwordHash).toBe(hash);
    expect(res[0].temporaryPassword).toBeUndefined();
  });

  it("passwords of existing accounts are never changed across any outcome", async () => {
    const { users, store } = memoryStore();
    await seedDomainReviewers(store, fastHash);
    users.push(legacy({ username: "other" }));
    users[1].role = "student"; // would-be hijack of reviewer #2 (all three identifiers match)
    const hashes = users.map((u) => u.passwordHash);
    await seedDomainReviewers(store, fastHash);
    await seedDomainReviewers(store, fastHash, { repair: true });
    expect(users.map((u) => u.passwordHash)).toEqual(hashes);
  });

  it("password generator is random and local-uri guard works", () => {
    expect(generateTemporaryPassword()).not.toBe(generateTemporaryPassword());
    expect(isLocalMongoUri("mongodb://127.0.0.1:27017/x")).toBe(true);
    expect(isLocalMongoUri("mongodb://localhost/x")).toBe(true);
    expect(isLocalMongoUri("mongodb+srv://u:p@cluster0.example.mongodb.net/x")).toBe(false);
    expect(isLocalMongoUri("mongodb://localhost,evil.example.com/x")).toBe(false);
  });
});
