/**
 * "Achievements by domain" card: the nine main review domains, counted with the platform's own effective domain
 * (stored `reviewDomain`, else `resolveReviewDomain` — the same rules the review list uses). Read-only and pure.
 */
import {
  DOMAIN_DEFINITIONS,
  REVIEW_DOMAINS,
  isReviewDomain,
  resolveReviewDomain,
  type ReviewDomain,
  type ReviewDomainDocLike,
} from "@/lib/achievement-review-domains";

/** The only fields the resolver reads; the aggregation groups identical combinations of them. */
const RESOLVER_FIELDS = [
  "reviewDomain",
  "achievementCategory",
  "inferredField",
  "domain",
  "olympiadField",
  "achievementClassification",
  "achievementType",
  "achievementName",
] as const;

export const domainGroupStage = (): { $group: { _id: Record<string, string>; count: { $sum: number } } } => ({
  $group: {
    _id: Object.fromEntries(RESOLVER_FIELDS.map((f) => [f, `$${f}`])),
    count: { $sum: 1 },
  },
});

/** Display names requested for this card. */
const LABELS_AR: Record<ReviewDomain, string> = {
  english: "اللغة الإنجليزية",
  math: "الرياضيات",
  arabic: "اللغة العربية",
  science: "العلوم",
  technical: "التقنية",
  cultural: "الثقافي",
  sportsArts: "الرياضة والفنون",
  talent: "موهبة",
  studentGuidance: "الإرشاد الطلابي",
};

export type DomainRow = { key: ReviewDomain; labelAr: string; labelEn: string; count: number; percent: number };

export type DomainStats = {
  total: number;
  classified: number;
  stored: number;
  derived: number;
  unclassified: number;
  /** Stored values that are not one of the nine keys. They are reported, never re-classified. */
  unknownStored: Array<{ key: string; count: number }>;
};

export const buildDomainDistribution = (
  groups: ReadonlyArray<{ _id: ReviewDomainDocLike | null; count: number }>
): { byDomain: DomainRow[]; domainStats: DomainStats } => {
  const counts = new Map<ReviewDomain, number>(REVIEW_DOMAINS.map((d) => [d, 0]));
  const unknown = new Map<string, number>();
  const stats = { total: 0, classified: 0, stored: 0, derived: 0, unclassified: 0 };

  for (const { _id, count } of groups) {
    const doc = _id ?? {};
    stats.total += count;
    const stored = String(doc.reviewDomain ?? "").trim();
    if (stored && !isReviewDomain(stored)) {
      const key = stored.slice(0, 40);
      unknown.set(key, (unknown.get(key) ?? 0) + count);
      continue;
    }
    const domain = resolveReviewDomain(doc);
    if (!domain) {
      stats.unclassified += count;
      continue;
    }
    counts.set(domain, (counts.get(domain) ?? 0) + count);
    stats.classified += count;
    if (stored) stats.stored += count;
    else stats.derived += count;
  }

  const byDomain = REVIEW_DOMAINS.map((key) => {
    const count = counts.get(key) ?? 0;
    return {
      key,
      labelAr: LABELS_AR[key],
      labelEn: DOMAIN_DEFINITIONS[key].en,
      count,
      percent: stats.classified ? Math.round((count / stats.classified) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.count - a.count); // stable: ties keep the canonical order

  return {
    byDomain,
    domainStats: { ...stats, unknownStored: [...unknown].map(([key, count]) => ({ key, count })) },
  };
};
