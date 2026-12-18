import { describe, expect, it } from "vitest";
import {
  DOMAIN_DEFINITIONS,
  DOMAIN_REVIEWER_ROLES,
  REVIEW_DOMAINS,
  REVIEW_SUBCATEGORIES,
  SUBCATEGORY_PARENT_DOMAIN,
  buildAdminResponsibleMongoFilter,
  buildDomainMongoFilter,
  buildReviewerScopeMongoFilter,
  buildSubcategoryMongoFilter,
  buildUnclassifiedMongoFilter,
  domainsForReviewerRole,
  isDomainReviewerRole,
  resolveResponsibleReviewer,
  resolveReviewDomain,
  resolveReviewDomainCertainty,
  resolveReviewSubcategory,
  subcategoriesForDomain,
  validateReviewClassification,
  type ReviewDomain,
  type ReviewSubcategory,
} from "@/lib/achievement-review-domains";
import { isAchievementReviewerRole } from "@/lib/achievement-reviewer-roles";
import { matches } from "@/lib/testing/mongo-filter-eval";

type Sample = [string, Record<string, unknown>, ReviewDomain | null, ReviewSubcategory | null];
const samples: Sample[] = [
  // stored values (new submissions)
  ["stored english", { reviewDomain: "english" }, "english", null],
  ["stored math", { reviewDomain: "math" }, "math", null],
  ["stored arabic", { reviewDomain: "arabic" }, "arabic", null],
  ["stored science", { reviewDomain: "science" }, "science", null],
  ["stored technical", { reviewDomain: "technical" }, "technical", null],
  ["stored cultural", { reviewDomain: "cultural" }, "cultural", null],
  ["stored sportsArts + visual arts", { reviewDomain: "sportsArts", reviewSubcategory: "visual_arts" }, "sportsArts", "visual_arts"],
  ["stored sportsArts + music", { reviewDomain: "sportsArts", reviewSubcategory: "music_instrument" }, "sportsArts", "music_instrument"],
  ["stored sportsArts, no sub", { reviewDomain: "sportsArts" }, "sportsArts", null],
  ["stored domain beats legacy fields", { reviewDomain: "technical", inferredField: "sports" }, "technical", null],
  ["sub-category ignored outside sportsArts", { reviewDomain: "math", reviewSubcategory: "photography" }, "math", null],
  ["invalid stored domain is not trusted", { reviewDomain: "hacker", inferredField: "mathematics" }, "math", null],
  // legacy derivation
  ["legacy swimming", { achievementName: "swimming", inferredField: "sports" }, "sportsArts", "physical_sports"],
  ["legacy music field", { inferredField: "music" }, "sportsArts", null],
  ["legacy ielts", { achievementType: "ielts" }, "english", null],
  ["legacy super speller", { achievementName: "super_speller", inferredField: "arabic_language" }, "english", null],
  ["legacy arabic reading", { achievementName: "arabic_reading", inferredField: "arabic_language" }, "arabic", null],
  ["legacy cultural classification", { achievementClassification: "cultural" }, "cultural", null],
  ["legacy mathematics", { inferredField: "mathematics" }, "math", null],
  ["legacy kangaroo", { achievementName: "kangaroo" }, "math", null],
  ["legacy physics olympiad", { achievementType: "olympiad", olympiadField: "physics" }, "science", null],
  ["legacy robotics", { inferredField: "robotics" }, "technical", null],
  ["legacy cybersecurity", { inferredField: "cybersecurity" }, "technical", null],
  ["legacy AI", { inferredField: "artificial_intelligence" }, "technical", null],
  // conflicting indicators
  ["robotics + olympiad type", { achievementType: "olympiad", inferredField: "robotics" }, "technical", null],
  ["informatics olympiad field", { achievementType: "olympiad", olympiadField: "informatics", achievementClassification: "academic" }, "technical", null],
  ["math inside scientific olympiad", { achievementType: "olympiad", achievementClassification: "academic", olympiadField: "mathematics" }, "math", null],
  ["english inside cultural activity", { achievementClassification: "cultural", inferredField: "english" }, "english", null],
  ["toefl inside cultural activity", { achievementClassification: "cultural", achievementType: "toefl" }, "english", null],
  ["sports beats academic", { inferredField: "sports", achievementClassification: "academic" }, "sportsArts", "physical_sports"],
  ["arabic beats academic", { inferredField: "arabic_language", achievementClassification: "academic" }, "arabic", null],
  ["math field beats technical classification", { achievementClassification: "technical", inferredField: "math" }, "math", null],
  // unclassified
  ["other", { achievementType: "other", inferredField: "other" }, null, null],
  ["empty", {}, null, null],
];

describe("main domains and sub-categories", () => {
  it("has exactly seven main domains and nine sub-categories", () => {
    expect(REVIEW_DOMAINS).toHaveLength(7);
    expect(REVIEW_SUBCATEGORIES).toHaveLength(9);
    for (const d of REVIEW_DOMAINS) {
      const def = DOMAIN_DEFINITIONS[d];
      expect(def.ar && def.en && def.descriptionAr && def.descriptionEn).toBeTruthy();
    }
  });

  it("arts and music are sub-categories of sportsArts only — never a main domain", () => {
    for (const d of REVIEW_DOMAINS) {
      expect(["arts", "music", "visual_arts", "physical_sports"]).not.toContain(d);
    }
    expect(SUBCATEGORY_PARENT_DOMAIN).toBe("sportsArts");
    expect(subcategoriesForDomain("sportsArts")).toHaveLength(9);
    expect(subcategoriesForDomain("all")).toHaveLength(9);
    expect(subcategoriesForDomain("math")).toHaveLength(0);
    expect(subcategoriesForDomain("technical")).toHaveLength(0);
  });

  it("every one of the seven domains has a responsible supervisor role; exactly five supervisor roles; no sixth", () => {
    expect([...DOMAIN_REVIEWER_ROLES].sort()).toEqual(
      ["culturalArabicReviewer", "englishReviewer", "scienceReviewer", "sportsReviewer", "technicalReviewer"]
    );
    for (const d of REVIEW_DOMAINS) expect(isDomainReviewerRole(DOMAIN_DEFINITIONS[d].reviewer)).toBe(true);
    expect(REVIEW_DOMAINS.filter((d) => DOMAIN_DEFINITIONS[d].reviewer === "technicalReviewer")).toEqual(["technical"]);
    expect([...domainsForReviewerRole("technicalReviewer")]).toEqual(["technical"]);
  });

  it("reviewer ↔ domain distribution", () => {
    expect([...domainsForReviewerRole("sportsReviewer")]).toEqual(["sportsArts"]);
    expect([...domainsForReviewerRole("culturalArabicReviewer")].sort()).toEqual(["arabic", "cultural"]);
    expect([...domainsForReviewerRole("englishReviewer")]).toEqual(["english"]);
    expect([...domainsForReviewerRole("scienceReviewer")].sort()).toEqual(["math", "science"]);
    for (const r of ["admin", "student", "supervisor", "", undefined]) expect(domainsForReviewerRole(r)).toEqual([]);
  });

  it("keeps the generic reviewer role list unchanged (domain roles are opt-in only)", () => {
    for (const r of ["admin", "supervisor", "schoolAdmin", "teacher", "judge"]) expect(isAchievementReviewerRole(r)).toBe(true);
    for (const r of DOMAIN_REVIEWER_ROLES) expect(isAchievementReviewerRole(r)).toBe(false);
  });
});

describe("classification of achievements", () => {
  it.each(samples)("%s", (_n, doc, domain, sub) => {
    expect(resolveReviewDomain(doc)).toBe(domain);
    expect(resolveReviewSubcategory(doc)).toBe(sub);
    expect(resolveResponsibleReviewer(doc)).toBe(domain ? DOMAIN_DEFINITIONS[domain].reviewer : "admin");
  });

  it("every main domain is exercised", () => {
    expect(new Set(samples.map((s) => s[2]).filter(Boolean))).toEqual(new Set(REVIEW_DOMAINS));
  });

  it("math is never physical sports; technical is never science", () => {
    expect(resolveReviewDomain({ inferredField: "math" })).not.toBe("sportsArts");
    expect(resolveReviewDomain({ inferredField: "sports" })).not.toBe("math");
    expect(resolveReviewDomain({ inferredField: "robotics" })).not.toBe("science");
    expect(DOMAIN_DEFINITIONS.technical.reviewer).not.toBe(DOMAIN_DEFINITIONS.science.reviewer);
  });

  it("Mongo filters agree with the JS resolver for every sample; domains never overlap", () => {
    for (const [name, doc, domain, sub] of samples) {
      const hit = REVIEW_DOMAINS.filter((d) => matches(buildDomainMongoFilter(d), doc));
      expect(hit, name).toEqual(domain ? [domain] : []);
      const subs = REVIEW_SUBCATEGORIES.filter((s) => matches(buildSubcategoryMongoFilter(s), doc));
      expect(subs, name).toEqual(sub ? [sub] : []);
      expect(matches(buildUnclassifiedMongoFilter(), doc), name).toBe(domain === null);
      expect(matches(buildAdminResponsibleMongoFilter(), doc), name).toBe(domain === null); // admin-only = unclassified; every domain has a supervisor now
    }
  });
});

describe("reviewer scope filters (what each supervisor may see)", () => {
  const sees = (role: string, doc: Record<string, unknown>) => matches(buildReviewerScopeMongoFilter(role), doc);
  const sports = { reviewDomain: "sportsArts", reviewSubcategory: "physical_sports" };
  const art = { reviewDomain: "sportsArts", reviewSubcategory: "visual_arts" };
  const music = { reviewDomain: "sportsArts", reviewSubcategory: "music_instrument" };
  const legacySports = { inferredField: "sports" };
  const math = { reviewDomain: "math" };
  const science = { reviewDomain: "science" };
  const cultural = { reviewDomain: "cultural" };
  const arabic = { reviewDomain: "arabic" };
  const english = { reviewDomain: "english" };
  const technical = { reviewDomain: "technical" };
  const legacyTech = { achievementType: "olympiad", inferredField: "robotics" };

  it("sports reviewer: sports, arts and music allowed; mathematics refused", () => {
    for (const d of [sports, art, music, legacySports]) expect(sees("sportsReviewer", d)).toBe(true);
    expect(sees("sportsReviewer", math)).toBe(false);
  });
  it("science reviewer: science and mathematics allowed", () => {
    expect(sees("scienceReviewer", science)).toBe(true);
    expect(sees("scienceReviewer", math)).toBe(true);
    for (const d of [sports, art, cultural, arabic, english]) expect(sees("scienceReviewer", d)).toBe(false);
  });
  it("cultural/Arabic reviewer: cultural and Arabic allowed", () => {
    expect(sees("culturalArabicReviewer", cultural)).toBe(true);
    expect(sees("culturalArabicReviewer", arabic)).toBe(true);
    for (const d of [english, math, science, sports]) expect(sees("culturalArabicReviewer", d)).toBe(false);
  });
  it("English reviewer: English only", () => {
    expect(sees("englishReviewer", english)).toBe(true);
    for (const d of [arabic, cultural, math, sports]) expect(sees("englishReviewer", d)).toBe(false);
  });
  it("technical supervisor sees technical only (stored + legacy) and nothing else", () => {
    expect(sees("technicalReviewer", technical)).toBe(true);
    expect(sees("technicalReviewer", legacyTech)).toBe(true);
    for (const d of [sports, art, music, cultural, arabic, english, math, science, {}, { reviewDomain: "bogus" }]) {
      expect(sees("technicalReviewer", d)).toBe(false);
    }
  });
  it("only the technical supervisor sees technical; every reviewer is refused unclassified; non-sports are refused arts/music", () => {
    for (const r of DOMAIN_REVIEWER_ROLES) {
      expect(sees(r, technical)).toBe(r === "technicalReviewer");
      expect(sees(r, legacyTech)).toBe(r === "technicalReviewer");
      expect(sees(r, {})).toBe(false);
      expect(sees(r, { reviewDomain: "bogus" })).toBe(false);
      if (r !== "sportsReviewer") for (const d of [art, music, sports]) expect(sees(r, d)).toBe(false);
    }
  });
  it("unknown roles see nothing", () => {
    expect(matches(buildReviewerScopeMongoFilter("admin"), { reviewDomain: "math" })).toBe(false);
  });
});

describe("server-side validation of submitted classification", () => {
  it("accepts absent values (legacy clients) and valid ids", () => {
    expect(validateReviewClassification({})).toEqual({ ok: true, reviewDomain: undefined, reviewSubcategory: undefined });
    expect(validateReviewClassification({ reviewDomain: "math" })).toMatchObject({ ok: true, reviewDomain: "math" });
    expect(validateReviewClassification({ reviewDomain: "sportsArts", reviewSubcategory: "photography" })).toMatchObject({ ok: true });
    expect(validateReviewClassification({ reviewDomain: "sportsArts", reviewSubcategory: "" })).toMatchObject({ ok: true });
  });
  it("rejects unknown ids and sub-categories outside sportsArts", () => {
    for (const bad of [
      { reviewDomain: "music" },
      { reviewDomain: "sports" },
      { reviewDomain: "Math" },
      { reviewDomain: "math", reviewSubcategory: "photography" },
      { reviewSubcategory: "photography" },
      { reviewDomain: "sportsArts", reviewSubcategory: "football" },
      { reviewDomain: { $ne: "x" } },
    ]) {
      expect(validateReviewClassification(bad as never).ok).toBe(false);
    }
  });
});

describe("certainty (read-only legacy audit)", () => {
  it.each([
    [{ reviewDomain: "math" }, "stored"],
    [{ inferredField: "mathematics" }, "high"],
    [{ achievementType: "ielts" }, "high"],
    [{ inferredField: "sports" }, "high"],
    [{ inferredField: "arabic_language" }, "low"],
    [{ achievementClassification: "cultural" }, "low"],
    [{ achievementType: "olympiad" }, "low"],
    [{ inferredField: "music" }, "low"],
    [{}, "none"],
  ])("%j → %s", (doc, expected) => {
    expect(resolveReviewDomainCertainty(doc)).toBe(expected);
  });
});
