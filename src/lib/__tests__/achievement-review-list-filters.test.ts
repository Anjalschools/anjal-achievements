import { describe, expect, it } from "vitest";
import { buildReviewListFilters, buildReviewerFilterPart } from "@/lib/achievement-review-list-filters";

import { matches } from "@/lib/testing/mongo-filter-eval";

const build = (i: Parameters<typeof buildReviewListFilters>[0]) => {
  const r = buildReviewListFilters(i);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const all = (parts: Record<string, unknown>[], doc: Record<string, unknown>) =>
  parts.every((p) => matches(p, doc));

describe("review list filters", () => {
  it("no filters / 'all' add nothing", () => {
    expect(build({}).parts).toEqual([]);
    expect(build({ domain: "all", reviewer: "all", subcategory: "all" })).toMatchObject({ parts: [], reviewer: null });
  });

  it("rejects invalid values instead of ignoring them", () => {
    for (const bad of [
      { domain: "music" },
      { domain: "sports" },
      { subcategory: "football" },
      { reviewer: "student" },
      { reviewer: "sixthReviewer" },
      { dateFrom: "2025-13-45" },
      { dateFrom: "yesterday" },
      { dateFrom: "2025-05-10", dateTo: "2025-05-01" },
    ]) {
      expect(buildReviewListFilters(bad).ok).toBe(false);
    }
    for (const r of ["sportsReviewer", "culturalArabicReviewer", "englishReviewer", "scienceReviewer", "technicalReviewer", "admin"]) {
      expect(buildReviewListFilters({ reviewer: r }).ok, r).toBe(true);
    }
    for (const k of ["english", "math", "arabic", "science", "technical", "cultural", "sportsArts"]) {
      expect(buildReviewListFilters({ domain: k }).ok).toBe(true);
    }
  });

  it("filters by submission date (createdAt), inclusive, from/to independently", () => {
    const doc = (iso: string) => ({ createdAt: new Date(iso), date: new Date("2020-01-01") });
    const both = build({ dateFrom: "2025-05-01", dateTo: "2025-05-31" }).parts;
    expect(all(both, doc("2025-05-01T00:30:00+03:00"))).toBe(true);
    expect(all(both, doc("2025-05-31T23:30:00+03:00"))).toBe(true);
    expect(all(both, doc("2025-04-30T23:30:00+03:00"))).toBe(false);
    expect(all(both, doc("2025-06-01T00:30:00+03:00"))).toBe(false);
    expect(all(build({ dateFrom: "2025-05-01" }).parts, doc("2030-01-01T00:00:00Z"))).toBe(true);
    expect(all(build({ dateTo: "2025-05-01" }).parts, doc("2030-01-01T00:00:00Z"))).toBe(false);
    // the date the student earned the achievement must not matter
    expect(all(both, { createdAt: new Date("2025-05-10"), date: new Date("2000-01-01") })).toBe(true);
  });

  it("domain + sub-category + date combine with AND", () => {
    const parts = build({ domain: "sportsArts", subcategory: "visual_arts", dateFrom: "2025-01-01", dateTo: "2025-12-31" }).parts;
    const art = { reviewDomain: "sportsArts", reviewSubcategory: "visual_arts", createdAt: new Date("2025-06-01") };
    expect(all(parts, art)).toBe(true);
    expect(all(parts, { ...art, createdAt: new Date("2024-06-01") })).toBe(false);
    expect(all(parts, { ...art, reviewSubcategory: "music_instrument" })).toBe(false);
    expect(all(parts, { reviewDomain: "math", createdAt: new Date("2025-06-01") })).toBe(false);
  });

  it("'unclassified' domain filter: admin only (a supervisor is refused, admin gets the unclassified filter)", () => {
    expect(buildReviewListFilters({ domain: "unclassified", viewerIsDomainReviewer: true }).ok).toBe(false);
    const admin = build({ domain: "unclassified" });
    expect(all(admin.parts, {})).toBe(true);
    expect(all(admin.parts, { reviewDomain: "math" })).toBe(false);
    expect(all(admin.parts, { achievementType: "olympiad", achievementCategory: "early_university_admission" })).toBe(true); // conflict
  });

  it("sub-category filter works across domains ('all' domain) and legacy sports", () => {
    const parts = build({ subcategory: "physical_sports" }).parts;
    expect(all(parts, { reviewDomain: "sportsArts", reviewSubcategory: "physical_sports" })).toBe(true);
    expect(all(parts, { inferredField: "sports" })).toBe(true);
    expect(all(parts, { reviewDomain: "sportsArts", reviewSubcategory: "photography" })).toBe(false);
    expect(all(parts, { reviewDomain: "math" })).toBe(false);
  });

  it("supervisor filter = responsible domains OR already decided by that role (admin: unclassified only)", () => {
    expect(build({ reviewer: "scienceReviewer" }).reviewer).toBe("scienceReviewer");
    expect(build({ reviewer: "admin" }).reviewer).toBe("admin");
    const science = buildReviewerFilterPart("scienceReviewer", ["abc"]);
    expect(matches(science, { _id: "x", reviewDomain: "math" })).toBe(false); // math has its own supervisor now
    expect(matches(science, { _id: "x", reviewDomain: "science" })).toBe(true);
    expect(matches(science, { _id: "abc", reviewDomain: "cultural" })).toBe(true);
    expect(matches(science, { _id: "x", reviewDomain: "technical" })).toBe(false);
    const admin = buildReviewerFilterPart("admin", ["abc"]);
    expect(matches(admin, { _id: "x", reviewDomain: "technical" })).toBe(false); // technical has its own supervisor now
    const tech = buildReviewerFilterPart("technicalReviewer", []);
    expect(matches(tech, { _id: "x", reviewDomain: "technical" })).toBe(true);
    expect(matches(tech, { _id: "x", reviewDomain: "science" })).toBe(false);
    expect(matches(admin, { _id: "x" })).toBe(true); // unclassified
    expect(matches(admin, { _id: "abc", reviewDomain: "math" })).toBe(true); // admin decided on it
    expect(matches(admin, { _id: "x", reviewDomain: "math" })).toBe(false);
  });
});
