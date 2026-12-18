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

  it("repairs a wrong role binding and refuses to take over foreign accounts", async () => {
    const { users, store } = memoryStore();
    await seedDomainReviewers(store, fastHash);
    users[0].role = "student";
    const r1 = await seedDomainReviewers(store, fastHash);
    expect(r1[0].outcome).toBe("exists_repaired");
    expect(users[0].role).toBe(buildReviewerAccountSpecs()[0].role);

    const other = memoryStore();
    other.users.push({ _id: 99, username: "someone", email: buildReviewerAccountSpecs()[0].email, studentId: "1" });
    const r2 = await seedDomainReviewers(other.store, fastHash);
    expect(r2[0].outcome).toBe("conflict");
    expect(other.users).toHaveLength(1 + 3);
  });

  it("password generator is random and local-uri guard works", () => {
    expect(generateTemporaryPassword()).not.toBe(generateTemporaryPassword());
    expect(isLocalMongoUri("mongodb://127.0.0.1:27017/x")).toBe(true);
    expect(isLocalMongoUri("mongodb://localhost/x")).toBe(true);
    expect(isLocalMongoUri("mongodb+srv://u:p@cluster0.example.mongodb.net/x")).toBe(false);
    expect(isLocalMongoUri("mongodb://localhost,evil.example.com/x")).toBe(false);
  });
});
