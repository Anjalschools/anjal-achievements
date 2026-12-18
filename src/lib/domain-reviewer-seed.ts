import crypto from "crypto";
import {
  DOMAIN_REVIEWER_ROLES,
  REVIEWER_ROLE_LABELS,
  type DomainReviewerRole,
} from "@/lib/achievement-review-domains";

export type ReviewerAccountSpec = {
  username: string;
  email: string;
  studentId: string;
  fullName: string;
  fullNameAr: string;
  role: DomainReviewerRole;
};

const USERNAME_BY_ROLE: Record<DomainReviewerRole, string> = {
  sportsReviewer: "reviewer.sports",
  culturalArabicReviewer: "reviewer.cultural-arabic",
  englishReviewer: "reviewer.english",
  scienceReviewer: "reviewer.science",
};

/** Reserved 10-digit ids (same convention as the bootstrap admin: 9000000001). */
const STUDENT_ID_BY_ROLE: Record<DomainReviewerRole, string> = {
  sportsReviewer: "9000000011",
  culturalArabicReviewer: "9000000012",
  englishReviewer: "9000000013",
  scienceReviewer: "9000000014",
};

export const buildReviewerAccountSpecs = (): ReviewerAccountSpec[] =>
  DOMAIN_REVIEWER_ROLES.map((role) => {
    const username = USERNAME_BY_ROLE[role];
    return {
      username,
      email: `${username}@anjal.local`,
      studentId: STUDENT_ID_BY_ROLE[role],
      fullName: REVIEWER_ROLE_LABELS[role].en,
      fullNameAr: REVIEWER_ROLE_LABELS[role].ar,
      role,
    };
  });

const LOWER = "abcdefghijkmnopqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_=+";

/** Cryptographically random temporary password (20 chars, all four classes present). */
export const generateTemporaryPassword = (length = 20): string => {
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const pick = (set: string) => set[crypto.randomInt(set.length)];
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

type ExistingUser = { _id: unknown; username?: string; email?: string; studentId?: string; role?: string };

/** Minimal persistence port so the logic is testable without a database. */
export type ReviewerSeedStore = {
  findConflicting: (spec: ReviewerAccountSpec) => Promise<ExistingUser[]>;
  create: (doc: Record<string, unknown>) => Promise<void>;
  update: (id: unknown, set: Record<string, unknown>) => Promise<void>;
};

export type ReviewerSeedResult = {
  username: string;
  role: DomainReviewerRole;
  outcome: "created" | "exists_ok" | "exists_repaired" | "conflict";
  /** Only set for newly created accounts. Never persisted in plain text. */
  temporaryPassword?: string;
  detail?: string;
};

export const seedDomainReviewers = async (
  store: ReviewerSeedStore,
  hashPassword: (plain: string) => Promise<string>,
  options: { generatePassword?: () => string } = {}
): Promise<ReviewerSeedResult[]> => {
  const gen = options.generatePassword ?? generateTemporaryPassword;
  const results: ReviewerSeedResult[] = [];

  for (const spec of buildReviewerAccountSpecs()) {
    const found = await store.findConflicting(spec);
    const own = found.find((u) => u.username === spec.username);
    const foreign = found.filter((u) => u !== own);

    if (foreign.length > 0) {
      results.push({
        username: spec.username,
        role: spec.role,
        outcome: "conflict",
        detail: "email or student id already used by another account; nothing changed",
      });
      continue;
    }

    if (own) {
      // Re-run: never reset the password. Only repair role / status binding.
      if (own.role === spec.role) {
        results.push({ username: spec.username, role: spec.role, outcome: "exists_ok" });
      } else {
        await store.update(own._id, { role: spec.role, status: "active" });
        results.push({ username: spec.username, role: spec.role, outcome: "exists_repaired" });
      }
      continue;
    }

    const temporaryPassword = gen();
    const passwordHash = await hashPassword(temporaryPassword);
    await store.create({
      fullName: spec.fullName,
      fullNameAr: spec.fullNameAr,
      email: spec.email,
      username: spec.username,
      studentId: spec.studentId,
      passwordHash,
      gender: "male",
      section: "arabic",
      grade: "g12",
      role: spec.role,
      status: "active",
      preferredLanguage: "ar",
      mustChangePassword: true,
    });
    results.push({ username: spec.username, role: spec.role, outcome: "created", temporaryPassword });
  }
  return results;
};

/** True only for loopback MongoDB hosts. */
export const isLocalMongoUri = (uri: string): boolean => {
  const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i.exec(uri.trim());
  if (!m) return false;
  const hosts = m[1].split(",").map((h) => h.replace(/:\d+$/, "").toLowerCase());
  return hosts.length > 0 && hosts.every((h) => h === "localhost" || h === "127.0.0.1" || h === "[::1]");
};
