/**
 * SINGLE SOURCE OF TRUTH for achievement review domains.
 *
 * Seven main domains (stable internal ids), nine sub-categories (all under `sportsArts`), and the
 * five reviewer roles. Everything else — add/edit form, admin + reviewer screens, API routes,
 * MongoDB scope filters, statistics, audit log — reads from this file. Do not re-implement the
 * distribution anywhere else.
 *
 *   domain      reviewer                             notes
 *   ---------   ----------------------------------   ---------------------------------------
 *   english     englishReviewer
 *   math        scienceReviewer                      independent of physical sports
 *   arabic      culturalArabicReviewer
 *   science     scienceReviewer
 *   technical   technicalReviewer                    not part of science (admin sees it too)
 *   cultural    culturalArabicReviewer
 *   sportsArts  sportsReviewer                       physical sports + arts + music via sub-categories
 *
 * Each achievement has exactly one main domain and an optional sub-category:
 *  1. the stored `reviewDomain` / `reviewSubcategory` (new submissions, validated server-side), or
 *  2. for legacy rows (no stored value) a derivation from existing fields — never written back.
 * Rows matching nothing are "unclassified": admin only (no supervisor ever sees them).
 *
 * Client-safe (no server-only imports).
 */

export const REVIEW_DOMAINS = [
  "english",
  "math",
  "arabic",
  "science",
  "technical",
  "cultural",
  "sportsArts",
] as const;
export type ReviewDomain = (typeof REVIEW_DOMAINS)[number];

export const DOMAIN_REVIEWER_ROLES = [
  "sportsReviewer",
  "culturalArabicReviewer",
  "englishReviewer",
  "scienceReviewer",
  "technicalReviewer",
] as const;
export type DomainReviewerRole = (typeof DOMAIN_REVIEWER_ROLES)[number];

export type DomainDefinition = {
  id: ReviewDomain;
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
  /** Reviewer role responsible, or "admin" when no reviewer role exists. */
  reviewer: DomainReviewerRole | "admin";
};

export const DOMAIN_DEFINITIONS: Record<ReviewDomain, DomainDefinition> = {
  english: {
    id: "english",
    ar: "اللغة الإنجليزية",
    en: "English language",
    descriptionAr: "القراءة والكتابة والتحدث بالإنجليزية، مسابقاتها وأنشطتها والمسابقات الدولية بها.",
    descriptionEn: "Reading, writing and speaking English; its competitions, activities and international contests.",
    reviewer: "englishReviewer",
  },
  math: {
    id: "math",
    ar: "الرياضيات",
    en: "Mathematics",
    descriptionAr: "مسابقات وأولمبيادات الرياضيات والتحديات الحسابية (مستقلة عن الرياضة البدنية).",
    descriptionEn: "Mathematics competitions, olympiads and numeric challenges (not physical sports).",
    reviewer: "scienceReviewer",
  },
  arabic: {
    id: "arabic",
    ar: "اللغة العربية",
    en: "Arabic language",
    descriptionAr: "القراءة والكتابة والتأليف والإلقاء والخطابة والشعر والأدب والكتابة الإبداعية ومسابقات العربية.",
    descriptionEn: "Arabic reading, writing, authoring, recitation, oratory, poetry, literature and creative writing.",
    reviewer: "culturalArabicReviewer",
  },
  science: {
    id: "science",
    ar: "العلوم",
    en: "Science",
    descriptionAr: "الأبحاث والتجارب والمشروعات والأولمبيادات والمسابقات والمعارض والابتكارات العلمية.",
    descriptionEn: "Research, experiments, projects, olympiads, competitions, fairs and scientific innovation.",
    reviewer: "scienceReviewer",
  },
  technical: {
    id: "technical",
    ar: "المجال التقني",
    en: "Technical",
    descriptionAr: "برمجة وتطبيقات، روبوتات، ذكاء اصطناعي، أمن سيبراني، ابتكارات رقمية، أنظمة وحلول تقنية ومشاريع إلكترونية.",
    descriptionEn: "Programming and apps, robotics, AI, cybersecurity, digital innovation, technical systems and electronic projects.",
    reviewer: "technicalReviewer",
  },
  cultural: {
    id: "cultural",
    ar: "المجال الثقافي",
    en: "Cultural",
    descriptionAr: "ثقافة عامة وقراءة عامة وأنشطة وفعاليات ومسابقات ثقافية وأدبية وفكرية ومعرفية.",
    descriptionEn: "General culture and reading; cultural, literary, intellectual and knowledge activities and contests.",
    reviewer: "culturalArabicReviewer",
  },
  sportsArts: {
    id: "sportsArts",
    ar: "الرياضة البدنية والفنون والموسيقى",
    en: "Physical sports, arts and music",
    descriptionAr: "الرياضة البدنية والفنون والموسيقى، بتصنيفات فرعية.",
    descriptionEn: "Physical sports, arts and music, with sub-categories.",
    reviewer: "sportsReviewer",
  },
};

/* ------------------------------------------------------------ sub-categories */

export const REVIEW_SUBCATEGORIES = [
  "physical_sports",
  "visual_arts",
  "design_visual",
  "crafts",
  "photography",
  "music_instrument",
  "vocal_performance",
  "composition",
  "art_music_competitions",
] as const;
export type ReviewSubcategory = (typeof REVIEW_SUBCATEGORIES)[number];

/** Sub-categories exist only under this domain. They never create a reviewer role. */
export const SUBCATEGORY_PARENT_DOMAIN: ReviewDomain = "sportsArts";

export const SUBCATEGORY_LABELS: Record<ReviewSubcategory, { ar: string; en: string }> = {
  physical_sports: { ar: "الرياضة البدنية", en: "Physical sports" },
  visual_arts: { ar: "الفنون التشكيلية والرسم", en: "Visual arts and drawing" },
  design_visual: { ar: "التصميم والفنون البصرية", en: "Design and visual arts" },
  crafts: { ar: "الأشغال اليدوية والحرف الفنية", en: "Handicrafts and artistic crafts" },
  photography: { ar: "التصوير الفوتوغرافي", en: "Photography" },
  music_instrument: { ar: "الموسيقى والعزف", en: "Music and instruments" },
  vocal_performance: { ar: "الغناء والأداء الموسيقي", en: "Singing and musical performance" },
  composition: { ar: "التأليف والتلحين", en: "Composition" },
  art_music_competitions: { ar: "المسابقات والمعارض الفنية والموسيقية", en: "Art and music competitions and exhibitions" },
};

export const isReviewDomain = (v: unknown): v is ReviewDomain =>
  typeof v === "string" && (REVIEW_DOMAINS as readonly string[]).includes(v);

export const isReviewSubcategory = (v: unknown): v is ReviewSubcategory =>
  typeof v === "string" && (REVIEW_SUBCATEGORIES as readonly string[]).includes(v);

/** Sub-categories offered for a domain filter (all of them when no domain is chosen). */
export const subcategoriesForDomain = (domain: ReviewDomain | "all" | "" | null | undefined): readonly ReviewSubcategory[] =>
  !domain || domain === "all" || domain === SUBCATEGORY_PARENT_DOMAIN ? REVIEW_SUBCATEGORIES : [];

/* ------------------------------------------------------------- reviewer roles */

export const REVIEWER_ROLE_LABELS: Record<DomainReviewerRole, { ar: string; en: string }> = {
  sportsReviewer: { ar: "مشرف الإنجازات الرياضية", en: "Sports achievements reviewer" },
  culturalArabicReviewer: { ar: "مشرف الثقافة واللغة العربية", en: "Cultural & Arabic reviewer" },
  englishReviewer: { ar: "مشرف اللغة الإنجليزية", en: "English language reviewer" },
  scienceReviewer: { ar: "مشرف الإنجازات العلمية", en: "Scientific achievements reviewer" },
  technicalReviewer: { ar: "مشرف المجال التقني", en: "Technical reviewer" },
};

export const isDomainReviewerRole = (role: unknown): role is DomainReviewerRole =>
  typeof role === "string" && (DOMAIN_REVIEWER_ROLES as readonly string[]).includes(role);

/** Main domains a reviewer role may see — derived from the role stored in the DB, never from input. */
export const domainsForReviewerRole = (role: unknown): readonly ReviewDomain[] =>
  isDomainReviewerRole(role) ? REVIEW_DOMAINS.filter((d) => DOMAIN_DEFINITIONS[d].reviewer === role) : [];

/** Reviewer responsible for a domain ("admin" only for unclassified rows, i.e. no domain). */
export const reviewerForDomain = (d: ReviewDomain | null): DomainReviewerRole | "admin" =>
  d ? DOMAIN_DEFINITIONS[d].reviewer : "admin";

export const RESPONSIBLE_LABELS: Record<DomainReviewerRole | "admin", { ar: string; en: string }> = {
  ...REVIEWER_ROLE_LABELS,
  admin: { ar: "الأدمن", en: "Admin" },
};

/* ------------------------------------------------------ server-side validation */

export type ReviewClassificationInput = { reviewDomain?: unknown; reviewSubcategory?: unknown };
export type ReviewClassificationResult =
  | { ok: true; reviewDomain?: ReviewDomain; reviewSubcategory?: ReviewSubcategory }
  | { ok: false; error: string };

const blank = (v: unknown): boolean => v === undefined || v === null || String(v).trim() === "";

/**
 * Validates what the browser sent. Absent values are fine (legacy clients: the domain is
 * derived); present values must be known ids, and a sub-category requires the sportsArts domain.
 */
export const validateReviewClassification = (input: ReviewClassificationInput): ReviewClassificationResult => {
  const d = blank(input.reviewDomain) ? undefined : String(input.reviewDomain).trim();
  const s = blank(input.reviewSubcategory) ? undefined : String(input.reviewSubcategory).trim();
  if (d !== undefined && !isReviewDomain(d)) return { ok: false, error: "Invalid reviewDomain" };
  if (s !== undefined && !isReviewSubcategory(s)) return { ok: false, error: "Invalid reviewSubcategory" };
  if (s !== undefined && d !== SUBCATEGORY_PARENT_DOMAIN) {
    return { ok: false, error: "reviewSubcategory requires reviewDomain=sportsArts" };
  }
  return { ok: true, reviewDomain: d as ReviewDomain | undefined, reviewSubcategory: s as ReviewSubcategory | undefined };
};

/* ------------------------------------------------- legacy derivation (no writes) */

type Evidence = {
  /** Values (case-insensitive, exact) of inferredField / domain / olympiadField. */
  fields?: readonly string[];
  classifications?: readonly string[];
  types?: readonly string[];
  /** achievementName slugs (stored competition / program). */
  names?: readonly string[];
};
type Rule = { domain: ReviewDomain; subcategory?: ReviewSubcategory; generic?: boolean } & Evidence;

/**
 * Evaluated top to bottom, first match wins.
 *  Tier 1 = specific evidence (field / competition slug / test type) — beats everything below.
 *  Tier 2 = generic evidence (classification / achievementType) — used only when tier 1 is silent.
 * robotics + olympiad → technical; mathematics inside an academic/scientific contest → math;
 * English field inside a cultural activity → english; sports field with an academic
 * classification → sportsArts.
 */
const RULES: readonly Rule[] = [
  // tier 1
  { domain: "english", fields: ["english", "english_language"], types: ["ielts", "toefl"], names: ["super_speller", "ielts", "toefl"] },
  {
    domain: "sportsArts",
    subcategory: "physical_sports",
    fields: ["sports", "sport"],
    names: ["swimming", "karate", "football", "volleyball", "badminton", "padel"],
  },
  { domain: "sportsArts", fields: ["arts", "art", "music", "fine_arts"] },
  {
    domain: "technical",
    fields: [
      "informatics", "robotics", "technology_innovation", "cybersecurity", "technology",
      "innovation_inventions", "science_engineering", "specifications_quality",
      "artificial_intelligence", "ai", "programming", "coding",
    ],
    names: ["bebras", "wro", "f1_schools", "smart_city_hackathon", "cyber_pioneers_hackathon"],
  },
  { domain: "math", fields: ["mathematics", "math"], names: ["kangaroo", "kaust_math"] },
  { domain: "arabic", fields: ["arabic_language", "arabic"], names: ["arabic_reading"] },
  {
    domain: "science",
    fields: ["science", "physics", "chemistry", "biology", "scientific_research", "space", "stem", "gifted", "academic_development"],
  },
  { domain: "cultural", fields: ["cultural", "social_work_excellence"], names: ["social_volunteer_programs"] },
  // tier 2
  { domain: "cultural", generic: true, classifications: ["cultural", "volunteer"] },
  { domain: "technical", generic: true, classifications: ["technical"] },
  { domain: "science", generic: true, classifications: ["academic", "research"], types: ["olympiad"] },
];

const norm = (v: unknown): string => String(v ?? "").trim().toLowerCase().replace(/\s+/g, "_");

export type ReviewDomainDocLike = {
  reviewDomain?: unknown;
  reviewSubcategory?: unknown;
  inferredField?: unknown;
  domain?: unknown;
  olympiadField?: unknown;
  achievementClassification?: unknown;
  achievementType?: unknown;
  achievementName?: unknown;
};

const ruleMatches = (rule: Evidence, doc: ReviewDomainDocLike): boolean => {
  const fieldVals = [doc.inferredField, doc.domain, doc.olympiadField].map(norm);
  if (rule.fields && fieldVals.some((v) => v && rule.fields!.includes(v))) return true;
  if (rule.classifications?.includes(norm(doc.achievementClassification))) return true;
  if (rule.types?.includes(norm(doc.achievementType))) return true;
  if (rule.names?.includes(norm(doc.achievementName))) return true;
  return false;
};

const derive = (doc: ReviewDomainDocLike): { domain: ReviewDomain; subcategory?: ReviewSubcategory } | null => {
  for (const r of RULES) if (ruleMatches(r, doc)) return { domain: r.domain, subcategory: r.subcategory };
  return null;
};

export type ReviewDomainCertainty = "stored" | "high" | "low" | "none";

/**
 * How sure the classification is (for the read-only legacy audit): stored = chosen at submission;
 * high = specific evidence; low = only generic evidence, or a known-ambiguous domain
 * (arabic/cultural from free-text, arts without sub-category); none = unclassified.
 */
export const resolveReviewDomainCertainty = (doc: ReviewDomainDocLike): ReviewDomainCertainty => {
  if (isReviewDomain(String(doc.reviewDomain ?? "").trim())) return "stored";
  for (const r of RULES) {
    if (!ruleMatches(r, doc)) continue;
    const ambiguous =
      r.generic === true || r.domain === "arabic" || r.domain === "cultural" || (r.domain === "sportsArts" && !r.subcategory);
    return ambiguous ? "low" : "high";
  }
  return "none";
};

/** Stored value wins; legacy rows fall back to the derivation. null = unclassified (admin only). */
export const resolveReviewDomain = (doc: ReviewDomainDocLike): ReviewDomain | null => {
  const stored = String(doc.reviewDomain ?? "").trim();
  if (isReviewDomain(stored)) return stored;
  return derive(doc)?.domain ?? null;
};

export const resolveReviewSubcategory = (doc: ReviewDomainDocLike): ReviewSubcategory | null => {
  const stored = String(doc.reviewDomain ?? "").trim();
  if (isReviewDomain(stored)) {
    const s = String(doc.reviewSubcategory ?? "").trim();
    return stored === SUBCATEGORY_PARENT_DOMAIN && isReviewSubcategory(s) ? s : null;
  }
  return derive(doc)?.subcategory ?? null;
};

/** Reviewer (or "admin") responsible for a document. */
export const resolveResponsibleReviewer = (doc: ReviewDomainDocLike): DomainReviewerRole | "admin" =>
  reviewerForDomain(resolveReviewDomain(doc));

/* ------------------------------------------------------------ mongo filters */

type Filter = Record<string, unknown>;

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Case-insensitive exact-match regexes (spaces in stored values are treated like "_"). */
const ciExact = (values: readonly string[]): RegExp[] =>
  values.map((v) => new RegExp(`^\\s*${esc(v).replace(/_/g, "[_\\s]")}\\s*$`, "i"));

const evidenceToMongo = (e: Evidence): Filter => {
  const or: Filter[] = [];
  if (e.fields?.length) {
    const rx = { $in: ciExact(e.fields) };
    or.push({ inferredField: rx }, { domain: rx }, { olympiadField: rx });
  }
  if (e.classifications?.length) or.push({ achievementClassification: { $in: [...e.classifications] } });
  if (e.types?.length) or.push({ achievementType: { $in: [...e.types] } });
  if (e.names?.length) or.push({ achievementName: { $in: ciExact(e.names) } });
  return { $or: or };
};

/** rule i matches AND no earlier rule matches — mirrors "first match wins". */
const ruleExclusive = (i: number): Filter => {
  const earlier = RULES.slice(0, i).map(evidenceToMongo);
  const own = evidenceToMongo(RULES[i]);
  return earlier.length ? { $and: [own, { $nor: earlier }] } : own;
};

const orOf = (parts: Filter[]): Filter => (parts.length === 1 ? parts[0] : { $or: parts });

/** No stored main domain (legacy row, or an invalid value that must not be trusted). */
const noStoredDomain: Filter = { reviewDomain: { $nin: [...REVIEW_DOMAINS] } };

/** Exactly the achievements `resolveReviewDomain` assigns to `domain`. */
export const buildDomainMongoFilter = (domain: ReviewDomain): Filter => {
  const derived = RULES.flatMap((r, i) => (r.domain === domain ? [ruleExclusive(i)] : []));
  return {
    $or: [{ reviewDomain: domain }, { $and: [noStoredDomain, orOf(derived)] }],
  };
};

/** Everything a reviewer role may see (union of its domains). Unknown role → nothing. */
export const buildReviewerScopeMongoFilter = (role: unknown): Filter => {
  const ds = domainsForReviewerRole(role);
  if (!ds.length) return { _id: { $in: [] } };
  return orOf(ds.map(buildDomainMongoFilter));
};

/** Exactly the achievements with this sub-category (stored, or derived for legacy rows). */
export const buildSubcategoryMongoFilter = (sub: ReviewSubcategory): Filter => {
  const derived = RULES.flatMap((r, i) => (r.subcategory === sub ? [ruleExclusive(i)] : []));
  const legacy: Filter[] = derived.length ? [{ $and: [noStoredDomain, orOf(derived)] }] : [];
  return {
    $or: [{ reviewDomain: SUBCATEGORY_PARENT_DOMAIN, reviewSubcategory: sub }, ...legacy],
  };
};

/** Achievements nobody is assigned to by rule or by stored value (admin only). */
export const buildUnclassifiedMongoFilter = (): Filter => ({
  $and: [noStoredDomain, { $nor: RULES.map(evidenceToMongo) }],
});

/**
 * Achievements only the admin is responsible for: the unclassified ones (every one of the seven
 * domains now has a supervisor). Used by the "supervisor = admin" filter.
 */
export const buildAdminResponsibleMongoFilter = (): Filter => buildUnclassifiedMongoFilter();
