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

type ExistingUser = {
  _id: unknown;
  username?: string;
  email?: string;
  studentId?: string;
  role?: string;
  status?: string;
};

/** Minimal persistence port so the logic is testable without a database. */
export type ReviewerSeedStore = {
  /** Every user whose username OR email OR studentId equals the spec's. */
  findConflicting: (spec: ReviewerAccountSpec) => Promise<ExistingUser[]>;
  create: (doc: Record<string, unknown>) => Promise<void>;
  /** Only ever called under an explicit, ownership-checked `repair`. Never receives a password. */
  update: (id: unknown, set: Record<string, unknown>) => Promise<void>;
};

export type ReviewerSeedResult = {
  username: string;
  role: DomainReviewerRole;
  outcome: "created" | "exists_ok" | "needs_repair" | "exists_repaired" | "conflict";
  /** Only set for newly created accounts. Never persisted in plain text. */
  temporaryPassword?: string;
  detail?: string;
};

const REVIEWER_ROLE_SET = new Set<string>(DOMAIN_REVIEWER_ROLES);

/**
 * Safety rules (never elevate an account just because one identifier matches):
 *  - nothing found                              → create (random password, mustChangePassword=true)
 *  - exactly one account matching username AND email AND studentId, role == spec.role, active
 *                                               → exists_ok, nothing touched
 *  - same single account, already one of the four reviewer roles but role/status drifted
 *                                               → needs_repair (nothing touched) unless `repair` is set
 *  - anything else (any identifier owned by another account, several matches, a non-reviewer role)
 *                                               → conflict, NOTHING changed
 *  A repair only rewrites role/status and forces mustChangePassword=true. Passwords are never read,
 *  generated or changed for an existing account.
 */
export const seedDomainReviewers = async (
  store: ReviewerSeedStore,
  hashPassword: (plain: string) => Promise<string>,
  options: { generatePassword?: () => string; repair?: boolean } = {}
): Promise<ReviewerSeedResult[]> => {
  const gen = options.generatePassword ?? generateTemporaryPassword;
  const results: ReviewerSeedResult[] = [];

  for (const spec of buildReviewerAccountSpecs()) {
    const found = await store.findConflicting(spec);
    const base = { username: spec.username, role: spec.role };

    if (found.length === 0) {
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
      results.push({ ...base, outcome: "created", temporaryPassword });
      continue;
    }

    const own = found.length === 1 ? found[0] : undefined;
    const matchesAllIdentifiers =
      !!own && own.username === spec.username && own.email === spec.email && own.studentId === spec.studentId;

    if (!own || !matchesAllIdentifiers) {
      results.push({
        ...base,
        outcome: "conflict",
        detail: "username, email or student id is already used by a different account; nothing changed",
      });
      continue;
    }
    if (!REVIEWER_ROLE_SET.has(String(own.role))) {
      results.push({
        ...base,
        outcome: "conflict",
        detail: `an existing account has these identifiers with role "${String(own.role)}"; it is never converted to a reviewer; nothing changed`,
      });
      continue;
    }
    if (own.role === spec.role && own.status === "active") {
      results.push({ ...base, outcome: "exists_ok" });
      continue;
    }
    if (!options.repair) {
      results.push({
        ...base,
        outcome: "needs_repair",
        detail: "reviewer account drifted (role/status); rerun with --repair to fix; nothing changed",
      });
      continue;
    }
    // Explicit repair of an account that is provably ours (all three identifiers, reviewer role):
    // fix role/status and force a password change. The password hash itself is untouched.
    await store.update(own._id, { role: spec.role, status: "active", mustChangePassword: true });
    results.push({ ...base, outcome: "exists_repaired" });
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
