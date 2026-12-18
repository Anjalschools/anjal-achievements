import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import AchievementReviewDecision, { type ReviewDecisionKind } from "@/models/AchievementReviewDecision";
import { domainsForReviewerRole, isDomainReviewerRole, resolveReviewDomain, resolveReviewSubcategory } from "@/lib/achievement-review-domains";
import type { ReviewerUser } from "@/lib/review-auth";
import { logAuditEvent, actorFromUser } from "@/lib/audit-log-service";

export class ReviewConflictError extends Error {
  constructor(message = "Achievement was changed by another reviewer") {
    super(message);
    this.name = "ReviewConflictError";
  }
}

/** Mongoose optimistic-concurrency failure (document changed since it was loaded). */
export const isVersionConflict = (e: unknown): boolean =>
  e instanceof ReviewConflictError ||
  (e instanceof Error && (e.name === "VersionError" || e.name === "ReviewConflictError"));

/**
 * Throws ReviewConflictError when the client says it reviewed status X but the stored status differs.
 * `expectedStatus` is optional: omitted = no check (legacy clients keep working).
 */
export const assertExpectedStatus = (current: unknown, expected: unknown): void => {
  if (typeof expected !== "string" || !expected.trim()) return;
  if (String(current ?? "") !== expected.trim()) throw new ReviewConflictError();
};

/** Statuses from which a domain (supervisor) reviewer may still decide. */
const DOMAIN_REVIEWER_DECIDABLE_STATUSES = new Set(["pending", "pending_review", "needs_revision"]);

/** A supervisor tried to change an already approved/rejected achievement (mapped to 409 by routes). */
export class ReviewStatusGuardError extends ReviewConflictError {
  constructor() {
    super("Supervisors can only review achievements that are pending or awaiting revision");
    this.name = "ReviewStatusGuardError";
  }
}

/** Domain reviewers only: refuse status changes unless currently pending / needs revision. Admin unaffected. */
export const assertDomainReviewerMayDecide = (role: unknown, currentStatus: unknown): void => {
  if (!isDomainReviewerRole(role)) return;
  if (!DOMAIN_REVIEWER_DECIDABLE_STATUSES.has(String(currentStatus ?? ""))) throw new ReviewStatusGuardError();
};

/** The mandatory audit row could not be written; the decision has NOT been applied. */
export class ReviewAuditError extends Error {
  constructor() {
    super("Review audit log is unavailable; the decision was not applied");
    this.name = "ReviewAuditError";
  }
}

type DecisionInput = {
  achievement: { _id: unknown; get: (k: string) => unknown };
  user: ReviewerUser;
  decision: ReviewDecisionKind;
  note?: string;
  previousStatus?: string;
  newStatus?: string;
};

const reportAuditFailure = async (input: DecisionInput, stage: "write" | "compensate", e: unknown) => {
  console.error("[review-decision:audit-failed]", stage, e instanceof Error ? e.message : "error");
  // Security/error log in the general audit log (best effort; logAuditEvent never throws).
  await logAuditEvent({
    actionType: "review_decision_audit_failure",
    entityType: "achievement",
    entityId: String(input.achievement._id),
    descriptionAr:
      stage === "write"
        ? "تعذّر تسجيل قرار المراجعة؛ لم يُطبَّق القرار"
        : "تعذّر تسجيل إلغاء قرار مراجعة لم يُحفظ",
    metadata: { stage, decision: input.decision, reviewerRole: String(input.user.role || "") },
    actor: actorFromUser(input.user as never),
    outcome: "failure",
  });
};

/**
 * Append one immutable decision row and return its id. THROWS ReviewAuditError on failure:
 * callers write the audit row BEFORE saving the status change, so a decision can never become
 * effective without its audit record (fail closed).
 */
export const recordReviewDecision = async (input: DecisionInput): Promise<mongoose.Types.ObjectId> => {
  try {
    await connectDB();
    const a = input.achievement;
    const doc = {
      reviewDomain: a.get("reviewDomain"),
      reviewSubcategory: a.get("reviewSubcategory"),
      inferredField: a.get("inferredField"),
      domain: a.get("domain"),
      olympiadField: a.get("olympiadField"),
      achievementClassification: a.get("achievementClassification"),
      achievementType: a.get("achievementType"),
      achievementName: a.get("achievementName"),
    };
    const role = String(input.user.role || "");
    const u = input.user as unknown as { fullNameAr?: string; fullName?: string; _id: mongoose.Types.ObjectId };
    const created = await AchievementReviewDecision.create({
      achievementId: a._id,
      decision: input.decision,
      reviewerId: u._id,
      reviewerName: String(u.fullNameAr || u.fullName || "").trim() || undefined,
      reviewerRole: role,
      reviewerDomains: domainsForReviewerRole(role).length ? [...domainsForReviewerRole(role)] : undefined,
      achievementDomain: resolveReviewDomain(doc) ?? undefined,
      achievementSubcategory: resolveReviewSubcategory(doc) ?? undefined,
      note: input.note ? input.note.slice(0, 4000) : undefined,
      previousStatus: input.previousStatus,
      newStatus: input.newStatus,
    } as never);
    return (created as unknown as { _id: mongoose.Types.ObjectId })._id;
  } catch (e) {
    await reportAuditFailure(input, "write", e);
    throw new ReviewAuditError();
  }
};

/** Append a compensating row when the status change failed to save after its audit row was written. */
export const voidReviewDecision = async (input: DecisionInput, decisionId: mongoose.Types.ObjectId): Promise<void> => {
  try {
    await connectDB();
    const role = String(input.user.role || "");
    await AchievementReviewDecision.create({
      achievementId: input.achievement._id,
      decision: input.decision,
      reviewerId: (input.user as unknown as { _id: mongoose.Types.ObjectId })._id,
      reviewerRole: role,
      previousStatus: input.previousStatus,
      newStatus: input.previousStatus,
      outcome: "not_applied",
      voidsDecisionId: decisionId,
    } as never);
  } catch (e) {
    await reportAuditFailure(input, "compensate", e);
  }
};

/**
 * Audit-first save: write the decision row, then run `save`. If `save` fails (VersionError, validation…),
 * a compensating "not_applied" row voids the decision and the original error is rethrown.
 */
export const saveWithReviewAudit = async (input: DecisionInput, save: () => Promise<unknown>): Promise<void> => {
  const decisionId = await recordReviewDecision(input);
  try {
    await save();
  } catch (e) {
    await voidReviewDecision(input, decisionId);
    throw e;
  }
};

/** Drop voided decisions and their compensating rows (for reviewer-facing history). */
export const dropVoidedDecisions = <T extends { _id?: unknown; outcome?: string; voidsDecisionId?: unknown }>(
  rows: T[]
): T[] => {
  const voided = new Set(rows.filter((r) => r.voidsDecisionId).map((r) => String(r.voidsDecisionId)));
  return rows.filter((r) => r.outcome !== "not_applied" && !voided.has(String(r._id)));
};

/** Shared HTTP mapping for review routes; returns null when the error is not a review-specific one. */
export const reviewErrorStatus = (e: unknown): { status: number; error: string } | null => {
  if (e instanceof ReviewStatusGuardError)
    return { status: 409, error: "Supervisors can only review achievements that are pending or awaiting revision." };
  if (isVersionConflict(e))
    return { status: 409, error: "Achievement was changed by another reviewer. Reload and review again." };
  if (e instanceof ReviewAuditError) return { status: 500, error: "Review audit log is unavailable; nothing was changed." };
  return null;
};
