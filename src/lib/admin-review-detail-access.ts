import { isDomainReviewerRole } from "@/lib/achievement-review-domains";

/** Roles that already had access to the review detail screen before domain reviewers existed. */
export const LEGACY_REVIEW_DETAIL_ROLES = [
  "admin",
  "supervisor",
  "schoolAdmin",
  "teacher",
  "judge",
] as const;

/** Client-side gate for the review detail screen (the API remains the source of truth). */
export const canOpenReviewDetailScreen = (role: unknown): boolean =>
  (typeof role === "string" &&
    (LEGACY_REVIEW_DETAIL_ROLES as readonly string[]).includes(role)) ||
  isDomainReviewerRole(role);

/**
 * Which blocks of the detail screen a role sees. Domain reviewers only get the review decision
 * (approve / request revision / reject) — never admin editing, publishing visibility, internal admin
 * notes, duplicate marking, AI tools, delete, feature, or principal / activity sign-offs: the
 * corresponding endpoints are closed to them and the API withholds the data.
 */
export const getReviewDetailCapabilities = (role: unknown) => {
  const domainReviewer = isDomainReviewerRole(role);
  return {
    domainReviewer,
    showAdminEdit: role === "admin",
    showVisibilityCard: !domainReviewer,
    showAdminWorkflowCard: !domainReviewer,
    showAiTools: !domainReviewer,
  };
};
