import { MIN_STRONG_PASSWORD_LENGTH, validateStrongPassword } from "@/lib/strong-password-policy";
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
  mathReviewer: "supervisor.math",
  talentReviewer: "supervisor.talent",
  studentGuidanceReviewer: "supervisor.studentGuidance",
};

/** Reserved 10-digit ids (same convention as the bootstrap admin: 9000000001). */
const STUDENT_ID_BY_ROLE: Record<DomainReviewerRole, string> = {
  sportsReviewer: "9000000011",
  culturalArabicReviewer: "9000000012",
  englishReviewer: "9000000013",
  scienceReviewer: "9000000014",
  technicalReviewer: "9000000015",
  mathReviewer: "9000000016",
  talentReviewer: "9000000017",
  studentGuidanceReviewer: "9000000018",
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

export const MIN_INITIAL_PASSWORD_LENGTH = MIN_STRONG_PASSWORD_LENGTH;

/**
 * Validity rule for the initial password: the shared strong policy (at least 12 characters, lowercase,
 * uppercase, digit, symbol, no whitespace). The reason NEVER contains the value itself.
 */
export const validateInitialPassword = validateStrongPassword;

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
  /**
   * Optional all-or-nothing wrapper. When present, EVERY write of a run (creates and repairs) happens inside it with a
   * store bound to the same transaction; if anything throws, nothing is kept. The real script supplies a MongoDB
   * transaction; stores without it write one by one (each account is still independent and re-runnable).
   */
  transaction?: <T>(work: (tx: ReviewerSeedStore) => Promise<T>) => Promise<T>;
};

export type ReviewerSeedResult = {
  username: string;
  role: DomainReviewerRole;
  outcome: "created" | "exists_ok" | "needs_repair" | "exists_repaired" | "conflict" | "aborted";
  detail?: string;
};

const REVIEWER_ROLE_SET = new Set<string>(DOMAIN_REVIEWER_ROLES);

type Plan =
  | { kind: "create"; spec: ReviewerAccountSpec }
  | { kind: "exists_ok"; spec: ReviewerAccountSpec }
  | { kind: "needs_repair"; spec: ReviewerAccountSpec; detail: string }
  | { kind: "repair"; spec: ReviewerAccountSpec; id: unknown }
  | { kind: "conflict"; spec: ReviewerAccountSpec; detail: string };

/**
 * Safety rules (never elevate an account just because one identifier matches):
 *  - nothing found                              → create (shared initial password hashed, mustChangePassword=true)
 *  - exactly one account matching username AND email AND studentId, role == spec.role, active
 *                                               → exists_ok, nothing touched
 *  - same single account, already one of the eight reviewer roles but role/status drifted
 *                                               → needs_repair (nothing touched) unless `repair` is set
 *  - anything else (any identifier owned by another account, several matches, a non-reviewer role — including the
 *    generic `supervisor`)                       → conflict
 *
 * ALL-OR-NOTHING: the eight accounts are first planned WITHOUT any write. If any account is a conflict, NOTHING is
 * created or changed for any account (the others are reported as `aborted`). Otherwise every write runs inside one
 * transaction when the store provides one. A repair only rewrites role/status and forces mustChangePassword=true.
 * Passwords are never read, generated or changed for an existing account; only accounts that are created get a hash.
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

  // ---- Phase 1: read-only planning of all eight accounts ----
  const plans: Plan[] = [];
  for (const spec of buildReviewerAccountSpecs()) {
    const found = await store.findConflicting(spec);
    if (found.length === 0) {
      plans.push({ kind: "create", spec });
      continue;
    }
    const own = found.length === 1 ? found[0] : undefined;
    const matchesAllIdentifiers =
      !!own && own.username === spec.username && own.email === spec.email && own.studentId === spec.studentId;
    if (!own || !matchesAllIdentifiers) {
      plans.push({ kind: "conflict", spec, detail: "username, email or student id is already used by a different account; nothing changed" });
    } else if (!REVIEWER_ROLE_SET.has(String(own.role))) {
      plans.push({
        kind: "conflict",
        spec,
        detail: `an existing account has these identifiers with role "${String(own.role)}"; it is never converted to a reviewer; nothing changed`,
      });
    } else if (own.role === spec.role && own.status === "active") {
      plans.push({ kind: "exists_ok", spec });
    } else if (!options.repair) {
      plans.push({ kind: "needs_repair", spec, detail: "reviewer account drifted (role/status); rerun with --repair to fix; nothing changed" });
    } else {
      plans.push({ kind: "repair", spec, id: own._id });
    }
  }

  const resultOf = (pl: Plan, outcome: ReviewerSeedResult["outcome"], detail?: string): ReviewerSeedResult => ({
    username: pl.spec.username,
    role: pl.spec.role,
    outcome,
    ...(detail ? { detail } : {}),
  });

  if (plans.some((pl) => pl.kind === "conflict")) {
    return plans.map((pl) =>
      pl.kind === "conflict"
        ? resultOf(pl, "conflict", pl.detail)
        : resultOf(pl, "aborted", "not applied: another target account has a conflict, so nothing was created or changed for any account")
    );
  }

  // ---- Phase 2: all writes, in one transaction when the store supports it ----
  const writes = async (tx: ReviewerSeedStore): Promise<ReviewerSeedResult[]> => {
    const out: ReviewerSeedResult[] = [];
    for (const pl of plans) {
      if (pl.kind === "create") {
        const spec = pl.spec;
        await tx.create({
          fullName: spec.fullName,
          fullNameAr: spec.fullNameAr,
          email: spec.email,
          username: spec.username,
          studentId: spec.studentId,
          passwordHash: await hashPassword(initialPassword),
          gender: "male",
          section: "arabic",
          grade: "g12",
          role: spec.role,
          status: "active",
          preferredLanguage: "ar",
          mustChangePassword: true,
        });
        out.push(resultOf(pl, "created"));
      } else if (pl.kind === "repair") {
        // Explicit repair of an account that is provably ours (all three identifiers, reviewer role).
        await tx.update(pl.id, { role: pl.spec.role, status: "active", mustChangePassword: true });
        out.push(resultOf(pl, "exists_repaired"));
      } else if (pl.kind === "exists_ok") {
        out.push(resultOf(pl, "exists_ok"));
      } else if (pl.kind === "needs_repair") {
        out.push(resultOf(pl, "needs_repair", pl.detail));
      }
    }
    return out;
  };
  return store.transaction ? store.transaction(writes) : writes(store);
};

/** True only for loopback MongoDB hosts. */
export const isLocalMongoUri = (uri: string): boolean => {
  const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i.exec(uri.trim());
  if (!m) return false;
  const hosts = m[1].split(",").map((h) => h.replace(/:\d+$/, "").toLowerCase());
  return hosts.length > 0 && hosts.every((h) => h === "localhost" || h === "127.0.0.1" || h === "[::1]");
};
