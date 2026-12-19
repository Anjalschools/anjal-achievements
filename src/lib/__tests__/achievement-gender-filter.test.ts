import { describe, expect, it } from "vitest";
import { matches } from "@/lib/testing/mongo-filter-eval";
import { buildGenderFilterPart, buildGenderStudentQuery, parseGenderFilter } from "@/lib/achievement-gender-filter";
import { buildReviewerScopeMongoFilter } from "@/lib/achievement-review-domains";

describe("gender filter — parsing", () => {
  it("empty / all → no filter; male / female accepted", () => {
    for (const v of [undefined, null, "", "  ", "all"]) expect(parseGenderFilter(v)).toEqual({ ok: true, gender: null });
    expect(parseGenderFilter("male")).toEqual({ ok: true, gender: "male" });
    expect(parseGenderFilter(" female ")).toEqual({ ok: true, gender: "female" });
  });
  it("anything else is refused, not ignored", () => {
    for (const v of ["Male", "FEMALE", "m", "f", "ذكر", "other", "male,female", "{$ne:null}", "1", "true"]) {
      expect(parseGenderFilter(v).ok, v).toBe(false);
    }
  });
  it("the user query reads the account's gender field only (never names)", () => {
    expect(buildGenderStudentQuery("male")).toEqual({ role: "student", gender: "male" });
    expect(JSON.stringify(buildGenderStudentQuery("female"))).not.toMatch(/name|email/i);
  });
});

describe("gender filter — query part (evaluated on mock rows)", () => {
  const A = "a1", B = "b2";
  const rows = {
    linkedMale: { userId: A },
    linkedFemale: { userId: B },
    extFemale: { studentSourceType: "external_student", studentSnapshot: { gender: "female" } },
    alumniMale: { studentSourceType: "alumni_student", studentSnapshot: { gender: "male" } },
    extNoGender: { studentSourceType: "external_student", studentSnapshot: {} },
    linkedWithOldSnapshot: { userId: B, studentSourceType: "linked_user", studentSnapshot: { gender: "male" } },
    orphan: {},
  };
  const pick = (g: "male" | "female", ids: string[]) =>
    Object.entries(rows).filter(([, d]) => matches(buildGenderFilterPart(g, ids), d)).map(([k]) => k).sort();

  it("male = linked male students + male external/alumni snapshots", () => {
    expect(pick("male", [A])).toEqual(["alumniMale", "linkedMale"]);
  });
  it("female = linked female students + female external snapshots; a linked student's stale snapshot never decides", () => {
    expect(pick("female", [B])).toEqual(["extFemale", "linkedFemale", "linkedWithOldSnapshot"]);
  });
  it("rows without a reliable gender match neither value", () => {
    for (const g of ["male", "female"] as const) {
      const got = pick(g, [A, B].filter(() => false));
      expect(got).not.toContain("extNoGender");
      expect(got).not.toContain("orphan");
    }
  });
  it("with no matching accounts only snapshot rows remain, and the filter stays valid", () => {
    expect(pick("female", [])).toEqual(["extFemale"]);
    expect(buildGenderFilterPart("male", []).$or).toHaveLength(1);
  });
  it("male and female are disjoint", () => {
    const m = pick("male", [A]);
    const f = pick("female", [B]);
    expect(m.filter((x) => f.includes(x))).toEqual([]);
  });
  it("it can only narrow: AND-ed with a supervisor scope it never exposes rows outside that scope", () => {
    const scope = buildReviewerScopeMongoFilter("mathReviewer");
    const part = buildGenderFilterPart("male", [A]);
    const inScope = { userId: A, reviewDomain: "math" };
    const outOfScope = { userId: A, reviewDomain: "science" };
    const unclassified = { userId: A, achievementType: "other" };
    const both = (d: Record<string, unknown>) => matches({ $and: [scope!, part] }, d);
    expect(both(inScope)).toBe(true);
    expect(both(outOfScope)).toBe(false);
    expect(both(unclassified)).toBe(false);
  });
});
