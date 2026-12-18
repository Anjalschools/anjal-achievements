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
  sportsReviewer: "supervisor.sports",
  scienceReviewer: "supervisor.science",
  culturalArabicReviewer: "supervisor.culture",
  englishReviewer: "supervisor.english",
  technicalReviewer: "supervisor.technical",
};

/** Reserved 10-digit ids (same convention as the bootstrap admin: 9000000001). */
const STUDENT_ID_BY_ROLE: Record<DomainReviewerRole, string> = {
  sportsReviewer: "9000000011",
  culturalArabicReviewer: "9000000012",
  englishReviewer: "9000000013",
  scienceReviewer: "9000000014",
  technicalReviewer: "9000000015",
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

/** Name of the only place the shared initial password may come from. */
export const INITIAL_PASSWORD_ENV = "SUPERVISOR_INITIAL_PASSWORD";

export const MIN_INITIAL_PASSWORD_LENGTH = 12;

/**
 * Validity rule for the initial password: at least 12 characters, with a lowercase letter, an uppercase
 * letter, a digit and a symbol, and no whitespace. The reason NEVER contains the value itself.
 */
export const validateInitialPassword = (value: unknown): { ok: true } | { ok: false; reason: string } => {
  if (typeof value !== "string" || value.length === 0) return { ok: false, reason: "is not set" };
  if (value.length < MIN_INITIAL_PASSWORD_LENGTH) {
    return { ok: false, reason: `must be at least ${MIN_INITIAL_PASSWORD_LENGTH} characters` };
  }
  if (/\s/.test(value)) return { ok: false, reason: "must not contain whitespace" };
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
    return { ok: false, reason: "must contain lowercase, uppercase, a digit and a symbol" };
  }
  return { ok: true };
};

/** Thrown BEFORE any account is read or written. The message never includes the password. */
export class InitialPasswordError extends Error {
  constructor(reason: string) {
    super(`${INITIAL_PASSWORD_ENV} ${reason}; no accounts were provisioned`);
    this.name = "InitialPasswordError";
  }
}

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
  detail?: string;
};

const REVIEWER_ROLE_SET = new Set<string>(DOMAIN_REVIEWER_ROLES);

/**
 * Safety rules (never elevate an account just because one identifier matches):
 *  - nothing found                              → create (shared initial password hashed, mustChangePassword=true)
 *  - exactly one account matching username AND email AND studentId, role == spec.role, active
 *                                               → exists_ok, nothing touched
 *  - same single account, already one of the five reviewer roles but role/status drifted
 *                                               → needs_repair (nothing touched) unless `repair` is set
 *  - anything else (any identifier owned by another account, several matches, a non-reviewer role)
 *                                               → conflict, NOTHING changed
 *  A repair only rewrites role/status and forces mustChangePassword=true. Passwords are never read,
 *  generated or changed for an existing account.
 */
export const seedDomainReviewers = async (
  store: ReviewerSeedStore,
  hashPassword: (plain: string) => Promise<string>,
  options: { initialPassword?: string; repair?: boolean } = {}
): Promise<ReviewerSeedResult[]> => {
  // Fail closed and early: no fallback, no generated password, nothing touched.
  const check = validateInitialPassword(options.initialPassword);
  if (!check.ok) throw new InitialPasswordError(check.reason);
  const initialPassword = options.initialPassword as string;
  const results: ReviewerSeedResult[] = [];

  for (const spec of buildReviewerAccountSpecs()) {
    const found = await store.findConflicting(spec);
    const base = { username: spec.username, role: spec.role };

    if (found.length === 0) {
      const passwordHash = await hashPassword(initialPassword);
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
      results.push({ ...base, outcome: "created" });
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
