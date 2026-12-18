import {
  buildAdminResponsibleMongoFilter,
  buildDomainMongoFilter,
  buildSubcategoryMongoFilter,
  buildUnclassifiedMongoFilter,
  domainsForReviewerRole,
  isDomainReviewerRole,
  isReviewDomain,
  isReviewSubcategory,
  type DomainReviewerRole,
} from "@/lib/achievement-review-domains";

type Filter = Record<string, unknown>;

/** School calendar day boundaries are interpreted in Riyadh time (UTC+3). */
const TZ_OFFSET = "+03:00";
const DAY_RX = /^\d{4}-\d{2}-\d{2}$/;

const parseDay = (v: string, endOfDay: boolean): Date | null => {
  if (!DAY_RX.test(v)) return null;
  const d = new Date(`${v}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}${TZ_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
};

export type ReviewListFilterInput = {
  domain?: string | null;
  subcategory?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  /** "all" | one of the reviewer roles | "admin" */
  reviewer?: string | null;
  /**
   * True when the caller is a domain supervisor. Supervisors may never filter on, or see, unclassified
   * rows (they are admin only), so the "unclassified" domain is refused for them.
   */
  viewerIsDomainReviewer?: boolean;
};

export type ReviewListFilterResult =
  | {
      ok: true;
      parts: Filter[];
      /** Supervisor filter still to resolve (needs the decisions collection). */
      reviewer: DomainReviewerRole | "admin" | null;
    }
  | { ok: false; error: string };

const clean = (v: string | null | undefined): string => String(v ?? "").trim();

/**
 * Pure builder for the extra review-list filters. Dates apply to the achievement's submission
 * time (`createdAt`), never to the date the student earned it. All parts are AND-ed.
 */
export const buildReviewListFilters = (input: ReviewListFilterInput): ReviewListFilterResult => {
  const parts: Filter[] = [];

  const domain = clean(input.domain);
  if (domain && domain !== "all") {
    if (domain === "unclassified") {
      if (input.viewerIsDomainReviewer === true) return { ok: false, error: "Invalid domain" };
      parts.push(buildUnclassifiedMongoFilter());
    } else {
      if (!isReviewDomain(domain)) return { ok: false, error: "Invalid domain" };
      parts.push(buildDomainMongoFilter(domain));
    }
  }

  const sub = clean(input.subcategory);
  if (sub && sub !== "all") {
    if (!isReviewSubcategory(sub)) return { ok: false, error: "Invalid subcategory" };
    parts.push(buildSubcategoryMongoFilter(sub));
  }

  const from = clean(input.dateFrom);
  const to = clean(input.dateTo);
  const created: Record<string, Date> = {};
  if (from) {
    const d = parseDay(from, false);
    if (!d) return { ok: false, error: "Invalid dateFrom" };
    created.$gte = d;
  }
  if (to) {
    const d = parseDay(to, true);
    if (!d) return { ok: false, error: "Invalid dateTo" };
    created.$lte = d;
  }
  if (created.$gte && created.$lte && created.$gte > created.$lte) {
    return { ok: false, error: "dateFrom is after dateTo" };
  }
  if (created.$gte || created.$lte) parts.push({ createdAt: created });

  const reviewer = clean(input.reviewer);
  let reviewerOut: DomainReviewerRole | "admin" | null = null;
  if (reviewer && reviewer !== "all") {
    if (reviewer === "admin" || isDomainReviewerRole(reviewer)) reviewerOut = reviewer;
    else return { ok: false, error: "Invalid reviewer" };
  }

  return { ok: true, parts, reviewer: reviewerOut };
};

/**
 * Supervisor filter: achievements that supervisor is responsible for (their domains; for the
 * admin: unclassified) OR on which an account with that role recorded a decision.
 */
export const buildReviewerFilterPart = (
  reviewer: DomainReviewerRole | "admin",
  decidedAchievementIds: unknown[]
): Filter => {
  const responsible =
    reviewer === "admin"
      ? buildAdminResponsibleMongoFilter()
      : { $or: domainsForReviewerRole(reviewer).map(buildDomainMongoFilter) };
  return { $or: [responsible, { _id: { $in: decidedAchievementIds } }] };
};
