/**
 * SINGLE SOURCE OF TRUTH for achievement review domains.
 *
 * Nine main domains (stable internal ids), nine sub-categories (all under `sportsArts`), and the
 * eight reviewer roles (one independent supervisor scope per domain group). Everything else — add/edit form, admin + reviewer screens, API routes,
 * MongoDB scope filters, statistics, audit log — reads from this file. Do not re-implement the
 * distribution anywhere else.
 *
 *   domain      reviewer                             notes
 *   ---------   ----------------------------------   ---------------------------------------
 *   english         englishReviewer
 *   math            mathReviewer                     independent of science and of physical sports
 *   arabic          culturalArabicReviewer
 *   science         scienceReviewer                  science ONLY (math has its own reviewer)
 *   technical       technicalReviewer                not part of science (admin sees it too)
 *   cultural        culturalArabicReviewer
 *   sportsArts      sportsReviewer                   physical sports + arts + music via sub-categories
 *   talent          talentReviewer                   Mawhiba, olympiads, Nasmo, Anjal distinction programmes
 *   studentGuidance studentGuidanceReviewer          Tamayuz programme, volunteering, early university admission
 *
 * Each achievement has exactly one main domain and an optional sub-category:
 *  1. the stored `reviewDomain` / `reviewSubcategory` (new submissions, validated server-side), or
 *  2. for legacy rows (no stored value) a derivation from existing fields — never written back.
 * Rows matching nothing are "unclassified": admin only (no supervisor ever sees them).
 *
 * Client-safe (no server-only imports).
 */

import { EXCELLENCE_PROGRAM_OPTIONS } from "@/constants/achievement-options";

export const REVIEW_DOMAINS = [
  "english",
  "math",
  "arabic",
  "science",
  "technical",
  "cultural",
  "sportsArts",
  "talent",
  "studentGuidance",
] as const;
export type ReviewDomain = (typeof REVIEW_DOMAINS)[number];

export const DOMAIN_REVIEWER_ROLES = [
  "sportsReviewer",
  "culturalArabicReviewer",
  "englishReviewer",
  "scienceReviewer",
  "technicalReviewer",
  "mathReviewer",
  "talentReviewer",
  "studentGuidanceReviewer",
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
    reviewer: "mathReviewer",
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
  talent: {
    id: "talent",
    ar: "الموهبة",
    en: "Talent",
    descriptionAr: "مسابقات موهبة والأولمبيادات ونسمو وبرامج التدريب الصيفي والإثراء البحثي لموهبة وبرامج التمييز للأنجال.",
    descriptionEn: "Mawhiba competitions, olympiads, Nasmo, Mawhiba summer training, research enrichment and Anjal distinction programmes.",
    reviewer: "talentReviewer",
  },
  studentGuidance: {
    id: "studentGuidance",
    ar: "الإرشاد الطلابي",
    en: "Student guidance",
    descriptionAr: "برنامج تميز وبرامج التطوع والقبول المبكر بالجامعات.",
    descriptionEn: "The Tamayuz programme, volunteering programmes and early university admission.",
    reviewer: "studentGuidanceReviewer",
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
  scienceReviewer: { ar: "مشرف العلوم", en: "Science reviewer" },
  technicalReviewer: { ar: "مشرف المجال التقني", en: "Technical reviewer" },
  mathReviewer: { ar: "مشرف الرياضيات", en: "Mathematics reviewer" },
  talentReviewer: { ar: "مشرف الموهبة", en: "Talent reviewer" },
  studentGuidanceReviewer: { ar: "مشرف الإرشاد الطلابي", en: "Student guidance reviewer" },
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
  achievementCategory?: unknown;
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

/* ------------------------------------------------------- approved owner decisions */

/**
 * Explicit, owner-approved decisions. They are evaluated BEFORE the legacy evidence rules above.
 * If two of them point at different domains the row is a real conflict: it is NOT resolved by order,
 * it stays unclassified (admin only) until a human decides.
 */
type DecisionRule = { id: string; domain: ReviewDomain; test: (d: ReviewDomainDocLike) => boolean; mongo: () => Filter };

/** Award names that exist in the application's code list ("برنامج تميز"); never the Anjal distinction programmes. */
const EXCELLENCE_AWARD_CODES: readonly string[] = EXCELLENCE_PROGRAM_OPTIONS.map((o) => o.value as string).filter((v) => v !== "other");

export const DECISION_RULES: readonly DecisionRule[] = [
  { id: "A1", domain: "talent", test: (d) => norm(d.achievementType) === "olympiad", mongo: () => ({ achievementType: "olympiad" }) },
  { id: "A2", domain: "talent", test: (d) => norm(d.achievementType) === "gifted_discovery", mongo: () => ({ achievementType: "gifted_discovery" }) },
  { id: "A3", domain: "talent", test: (d) => norm(d.achievementType) === "mawhiba_annual", mongo: () => ({ achievementType: "mawhiba_annual" }) },
  { id: "A4", domain: "math", test: (d) => norm(d.achievementType) === "qudrat", mongo: () => ({ achievementType: "qudrat" }) },
  { id: "A5", domain: "science", test: (d) => norm(d.achievementType) === "sat", mongo: () => ({ achievementType: "sat" }) },
  { id: "A6", domain: "english", test: (d) => ["ielts", "toefl"].includes(norm(d.achievementType)), mongo: () => ({ achievementType: { $in: ["ielts", "toefl"] } }) },
  { id: "A7", domain: "studentGuidance", test: (d) => norm(d.achievementCategory) === "early_university_admission", mongo: () => ({ achievementCategory: "early_university_admission" }) },
  {
    id: "A8",
    domain: "studentGuidance",
    test: (d) => norm(d.achievementType) === "excellence_program" && EXCELLENCE_AWARD_CODES.includes(norm(d.achievementName)),
    mongo: () => ({ $and: [{ achievementType: "excellence_program" }, { achievementName: { $in: ciExact(EXCELLENCE_AWARD_CODES) } }] }),
  },
  { id: "A9", domain: "studentGuidance", test: (d) => norm(d.achievementName) === "social_volunteer_programs", mongo: () => ({ achievementName: { $in: ciExact(["social_volunteer_programs"]) } }) },
  { id: "PD1", domain: "studentGuidance", test: (d) => norm(d.inferredField) === "social_work_excellence", mongo: () => ({ inferredField: { $in: ciExact(["social_work_excellence"]) } }) },
];

/** Domains the matching decision rules point at (0 = none apply, 1 = decided, 2+ = conflict). */
export const explicitDecisionDomains = (doc: ReviewDomainDocLike): { ids: string[]; domains: ReviewDomain[] } => {
  const hits = DECISION_RULES.filter((r) => r.test(doc));
  return { ids: hits.map((h) => h.id), domains: [...new Set(hits.map((h) => h.domain))] };
};

const derive = (doc: ReviewDomainDocLike): { domain: ReviewDomain; subcategory?: ReviewSubcategory } | null => {
  const explicit = explicitDecisionDomains(doc);
  if (explicit.domains.length > 1) return null; // real conflict: admin only
  if (explicit.domains.length === 1) return { domain: explicit.domains[0] };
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
  const explicit = explicitDecisionDomains(doc);
  if (explicit.domains.length > 1) return "none";
  if (explicit.domains.length === 1) return explicit.ids.length === 1 && explicit.ids[0] === "PD1" ? "low" : "high";
  for (const r of RULES) {
    if (!ruleMatches(r, doc)) continue;
    const ambiguous =
      r.generic === true || r.domain === "arabic" || r.domain === "cultural" || (r.domain === "sportsArts" && !r.subcategory);
    return ambiguous ? "low" : "high";
  }
  return "none";
};

/**
 * Server-side enforcement for NEW and EDITED achievements. An owner-approved decision rule beats whatever the
 * browser chose (an olympiad is always `talent`, even if the student picked "science"). Two decisions that point
 * at different domains are a conflict: nothing is stored, so the row stays unclassified (admin only) until a
 * human decides. Without any explicit rule the validated choice of the student is kept.
 */
export type EnforcedReviewClassification = {
  reviewDomain: ReviewDomain | null;
  reviewSubcategory: ReviewSubcategory | null;
  source: "explicit" | "conflict" | "chosen";
};
export const applyExplicitReviewDomain = (
  chosen: { reviewDomain?: ReviewDomain; reviewSubcategory?: ReviewSubcategory },
  facts: ReviewDomainDocLike
): EnforcedReviewClassification => {
  const explicit = explicitDecisionDomains(facts);
  if (explicit.domains.length > 1) return { reviewDomain: null, reviewSubcategory: null, source: "conflict" };
  if (explicit.domains.length === 1) return { reviewDomain: explicit.domains[0], reviewSubcategory: null, source: "explicit" };
  return { reviewDomain: chosen.reviewDomain ?? null, reviewSubcategory: chosen.reviewSubcategory ?? null, source: "chosen" };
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
  const own = DECISION_RULES.filter((r) => r.domain === domain).map((r) => r.mongo());
  const others = DECISION_RULES.filter((r) => r.domain !== domain).map((r) => r.mongo());
  const derived: Filter[] = [];
  // explicit decision for this domain, and no decision pointing elsewhere (that would be a conflict)
  if (own.length) derived.push(others.length ? { $and: [orOf(own), { $nor: others }] } : orOf(own));
  // legacy evidence rules apply only when no explicit decision matched at all
  const legacy = RULES.flatMap((r, i) => (r.domain === domain ? [ruleExclusive(i)] : []));
  if (legacy.length) derived.push({ $and: [{ $nor: DECISION_RULES.map((r) => r.mongo()) }, orOf(legacy)] });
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
  const legacy: Filter[] = derived.length
    ? [{ $and: [noStoredDomain, { $nor: DECISION_RULES.map((r) => r.mongo()) }, orOf(derived)] }]
    : [];
  return {
    $or: [{ reviewDomain: SUBCATEGORY_PARENT_DOMAIN, reviewSubcategory: sub }, ...legacy],
  };
};

/** Achievements nobody is assigned to by rule or by stored value (admin only). */
export const buildUnclassifiedMongoFilter = (): Filter => {
  // Real conflicts: two explicit decisions pointing at different domains.
  const doms = [...new Set(DECISION_RULES.map((r) => r.domain))];
  const conflicts: Filter[] = [];
  for (let i = 0; i < doms.length; i++)
    for (let j = i + 1; j < doms.length; j++)
      conflicts.push({
        $and: [
          orOf(DECISION_RULES.filter((r) => r.domain === doms[i]).map((r) => r.mongo())),
          orOf(DECISION_RULES.filter((r) => r.domain === doms[j]).map((r) => r.mongo())),
        ],
      });
  const nothingMatches: Filter = {
    $and: [{ $nor: DECISION_RULES.map((r) => r.mongo()) }, { $nor: RULES.map(evidenceToMongo) }],
  };
  return { $and: [noStoredDomain, { $or: [...conflicts, nothingMatches] }] };
};

/**
 * Achievements only the admin is responsible for: the unclassified ones (every one of the seven
 * domains now has a supervisor). Used by the "supervisor = admin" filter.
 */
export const buildAdminResponsibleMongoFilter = (): Filter => buildUnclassifiedMongoFilter();
