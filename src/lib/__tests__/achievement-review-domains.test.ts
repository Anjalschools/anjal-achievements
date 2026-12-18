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
  ["legacy physics olympiad → talent (owner decision A1)", { achievementType: "olympiad", olympiadField: "physics" }, "talent", null],
  ["legacy robotics", { inferredField: "robotics" }, "technical", null],
  ["legacy cybersecurity", { inferredField: "cybersecurity" }, "technical", null],
  ["legacy AI", { inferredField: "artificial_intelligence" }, "technical", null],
  // conflicting indicators
  ["robotics + olympiad type → talent (A1 beats the subject)", { achievementType: "olympiad", inferredField: "robotics" }, "talent", null],
  ["informatics olympiad field", { achievementType: "olympiad", olympiadField: "informatics", achievementClassification: "academic" }, "talent", null],
  ["math inside scientific olympiad → talent (A1)", { achievementType: "olympiad", achievementClassification: "academic", olympiadField: "mathematics" }, "talent", null],
  ["english inside cultural activity", { achievementClassification: "cultural", inferredField: "english" }, "english", null],
  ["toefl inside cultural activity", { achievementClassification: "cultural", achievementType: "toefl" }, "english", null],
  ["sports beats academic", { inferredField: "sports", achievementClassification: "academic" }, "sportsArts", "physical_sports"],
  ["arabic beats academic", { inferredField: "arabic_language", achievementClassification: "academic" }, "arabic", null],
  ["math field beats technical classification", { achievementClassification: "technical", inferredField: "math" }, "math", null],
  // owner-approved decisions (A1–A9, PD1) — evaluated before the legacy evidence rules
  ["stored talent", { reviewDomain: "talent" }, "talent", null],
  ["stored studentGuidance", { reviewDomain: "studentGuidance" }, "studentGuidance", null],
  ["A2 gifted discovery", { achievementType: "gifted_discovery", inferredField: "general_talent" }, "talent", null],
  ["A3 mawhiba annual (math subject)", { achievementType: "mawhiba_annual", inferredField: "mathematics" }, "talent", null],
  ["A4 qudrat → math", { achievementType: "qudrat" }, "math", null],
  ["A4 qudrat beats a science-like field", { achievementType: "qudrat", inferredField: "academic_development" }, "math", null],
  ["A5 sat → science", { achievementType: "sat", inferredField: "academic_development" }, "science", null],
  ["A6 toefl → english", { achievementType: "toefl", inferredField: "academic_development" }, "english", null],
  ["A7 early university admission", { achievementCategory: "early_university_admission", inferredField: "academic_development" }, "studentGuidance", null],
  ["A8 excellence_program with an award code", { achievementType: "excellence_program", achievementName: "sheikh_abdulwahab_mousa" }, "studentGuidance", null],
  ["A8 needs the type: award code on another type is not decided", { achievementType: "competition", achievementName: "sheikh_abdulwahab_mousa" }, null, null],
  ["excellence_program with a legacy name is NOT decided", { achievementType: "excellence_program", achievementName: "legacy text" }, null, null],
  ["A9 volunteering name", { achievementType: "program", achievementName: "social_volunteer_programs" }, "studentGuidance", null],
  ["PD1 volunteering field alone", { achievementType: "program", inferredField: "social_work_excellence", achievementName: "legacy text" }, "studentGuidance", null],
  ["A9 and PD1 together are one domain", { achievementName: "social_volunteer_programs", inferredField: "social_work_excellence" }, "studentGuidance", null],
  ["generic words never decide: general_talent alone", { achievementType: "competition", inferredField: "general_talent" }, null, null],
  ["generic words never decide: excellence alone", { achievementType: "competition", inferredField: "excellence" }, null, null],
  ["conflict: olympiad + early admission → unclassified (not resolved by order)", { achievementType: "olympiad", achievementCategory: "early_university_admission" }, null, null],
  ["conflict: gifted discovery + volunteering name → unclassified", { achievementType: "gifted_discovery", achievementName: "social_volunteer_programs" }, null, null],
  ["conflict: qudrat + sat-like pair of different domains", { achievementType: "qudrat", achievementCategory: "early_university_admission" }, null, null],
  // unclassified
  ["other", { achievementType: "other", inferredField: "other" }, null, null],
  ["empty", {}, null, null],
];

describe("main domains and sub-categories", () => {
  it("has exactly nine main domains and nine sub-categories", () => {
    expect(REVIEW_DOMAINS).toHaveLength(9);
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

  it("every one of the nine domains has exactly one responsible supervisor role; exactly eight supervisor roles; no ninth", () => {
    expect([...DOMAIN_REVIEWER_ROLES].sort()).toEqual(
      ["culturalArabicReviewer", "englishReviewer", "mathReviewer", "scienceReviewer", "sportsReviewer", "studentGuidanceReviewer", "talentReviewer", "technicalReviewer"]
    );
    // property: every domain → one reviewer; every role covers at least one domain; no domain is shared by two roles
    const owners = new Map<string, string>();
    for (const r of DOMAIN_REVIEWER_ROLES) {
      expect(domainsForReviewerRole(r).length).toBeGreaterThan(0);
      for (const d of domainsForReviewerRole(r)) {
        expect(owners.has(d), `${d} is covered by two roles`).toBe(false);
        owners.set(d, r);
      }
    }
    expect([...owners.keys()].sort()).toEqual([...REVIEW_DOMAINS].sort());
    for (const d of REVIEW_DOMAINS) expect(isDomainReviewerRole(DOMAIN_DEFINITIONS[d].reviewer)).toBe(true);
    expect(REVIEW_DOMAINS.filter((d) => DOMAIN_DEFINITIONS[d].reviewer === "technicalReviewer")).toEqual(["technical"]);
    expect([...domainsForReviewerRole("technicalReviewer")]).toEqual(["technical"]);
  });

  it("reviewer ↔ domain distribution", () => {
    expect([...domainsForReviewerRole("sportsReviewer")]).toEqual(["sportsArts"]);
    expect([...domainsForReviewerRole("culturalArabicReviewer")].sort()).toEqual(["arabic", "cultural"]);
    expect([...domainsForReviewerRole("englishReviewer")]).toEqual(["english"]);
    expect([...domainsForReviewerRole("scienceReviewer")]).toEqual(["science"]); // science ONLY
    expect([...domainsForReviewerRole("mathReviewer")]).toEqual(["math"]); // math ONLY
    expect([...domainsForReviewerRole("talentReviewer")]).toEqual(["talent"]);
    expect([...domainsForReviewerRole("studentGuidanceReviewer")]).toEqual(["studentGuidance"]);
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
  const talent = { reviewDomain: "talent" };
  const guidance = { reviewDomain: "studentGuidance" };
  const legacyTech = { inferredField: "robotics" }; // (an olympiad would now be talent)

  it("sports reviewer: sports, arts and music allowed; mathematics refused", () => {
    for (const d of [sports, art, music, legacySports]) expect(sees("sportsReviewer", d)).toBe(true);
    expect(sees("sportsReviewer", math)).toBe(false);
  });
  it("science reviewer: science ONLY — mathematics, talent and guidance refused", () => {
    expect(sees("scienceReviewer", science)).toBe(true);
    for (const d of [math, talent, guidance, sports, art, cultural, arabic, english]) expect(sees("scienceReviewer", d)).toBe(false);
  });
  it("math reviewer: math ONLY — science refused (no implicit overlap)", () => {
    expect(sees("mathReviewer", math)).toBe(true);
    expect(sees("mathReviewer", { achievementType: "qudrat" })).toBe(true);
    for (const d of [science, talent, guidance, sports, cultural, arabic, english, technical]) expect(sees("mathReviewer", d)).toBe(false);
  });
  it("talent reviewer sees talent only; guidance reviewer sees guidance only (isolated both ways)", () => {
    expect(sees("talentReviewer", talent)).toBe(true);
    expect(sees("talentReviewer", { achievementType: "olympiad", inferredField: "robotics" })).toBe(true);
    expect(sees("talentReviewer", guidance)).toBe(false);
    expect(sees("studentGuidanceReviewer", guidance)).toBe(true);
    expect(sees("studentGuidanceReviewer", { achievementType: "program", inferredField: "social_work_excellence" })).toBe(true);
    expect(sees("studentGuidanceReviewer", talent)).toBe(false);
    expect(sees("studentGuidanceReviewer", { achievementType: "olympiad" })).toBe(false);
  });
  it("a real conflict between two decisions is invisible to every supervisor (admin only)", () => {
    const conflict = { achievementType: "olympiad", achievementCategory: "early_university_admission" };
    for (const r of DOMAIN_REVIEWER_ROLES) expect(sees(r, conflict)).toBe(false);
    expect(matches(buildUnclassifiedMongoFilter(), conflict)).toBe(true);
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
    [{ achievementType: "olympiad" }, "high"],
    [{ inferredField: "social_work_excellence" }, "low"],
    [{ achievementType: "olympiad", achievementCategory: "early_university_admission" }, "none"],
    [{ inferredField: "music" }, "low"],
    [{}, "none"],
  ])("%j → %s", (doc, expected) => {
    expect(resolveReviewDomainCertainty(doc)).toBe(expected);
  });
});
