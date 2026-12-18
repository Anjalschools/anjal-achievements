import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import AchievementReviewDecision, { type ReviewDecisionKind } from "@/models/AchievementReviewDecision";
import { domainsForReviewerRole, resolveReviewDomain, resolveReviewSubcategory } from "@/lib/achievement-review-domains";
import type { ReviewerUser } from "@/lib/review-auth";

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

/** Append one immutable decision row. Never throws into the caller's success path. */
export const recordReviewDecision = async (input: {
  achievement: { _id: unknown; get: (k: string) => unknown };
  user: ReviewerUser;
  decision: ReviewDecisionKind;
  note?: string;
  previousStatus?: string;
  newStatus?: string;
}): Promise<boolean> => {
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
    await AchievementReviewDecision.create({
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
    return true;
  } catch (e) {
    console.error("[review-decision:audit-write-failed]", e instanceof Error ? e.message : "error");
    return false;
  }
};
