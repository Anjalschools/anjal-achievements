import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReviewGenderFilter, { toReviewGenderValue } from "@/components/admin/ReviewGenderFilter";

describe("ReviewGenderFilter", () => {
  it("Arabic: label, aria-label and the three options (All / Male / Female)", () => {
    const html = renderToStaticMarkup(<ReviewGenderFilter value="all" onChange={() => undefined} isAr />);
    expect(html).toContain("الجنس");
    expect(html).toContain('aria-label="تصفية حسب الجنس"');
    for (const t of ["الكل", "ذكور", "إناث"]) expect(html).toContain(`>${t}<`);
    expect(html.match(/<option/g)).toHaveLength(3);
    for (const v of ["all", "male", "female"]) expect(html).toContain(`value="${v}"`);
  });
  it("English labels", () => {
    const html = renderToStaticMarkup(<ReviewGenderFilter value="male" onChange={() => undefined} isAr={false} />);
    for (const t of ["Gender", "All", "Male", "Female"]) expect(html).toContain(t);
    expect(html).toMatch(/<option value="male" selected/);
  });
  it("uses the same wrapping filter-bar styling as the other filters (no fixed width → wraps on small screens, follows RTL flow)", () => {
    const html = renderToStaticMarkup(<ReviewGenderFilter value="all" onChange={() => undefined} isAr />);
    expect(html).toContain("flex flex-col gap-1");
    expect(html).not.toMatch(/style=|width:|w-\[|\bml-|\bmr-|\bpl-|\bpr-/); // logical flow only: nothing left/right specific
  });
  it("only all / male / female can ever be selected", () => {
    expect(toReviewGenderValue("male")).toBe("male");
    expect(toReviewGenderValue("female")).toBe("female");
    for (const v of ["", "Male", "x", "other", "all"]) expect(toReviewGenderValue(v)).toBe("all");
  });
});

describe("review page wiring", () => {
  const src = readFileSync(join(process.cwd(), "src/app/(app)/admin/achievements/review/page.tsx"), "utf8");
  it("is visible to every role (not inside the admin-only domain/reviewer block), sent to the API, refetches, resets page and Reset", () => {
    expect(src).toContain("<ReviewGenderFilter");
    expect(src).toContain('params.set("gender", genderFilter)');
    expect(src).toMatch(/listOrder, domainFilter, genderFilter,/); // part of the load callback dependencies
    expect(src).toContain('setGenderFilter("all");'); // Reset
    const opener = src.indexOf("{!isDomainReviewerRole(userRole) ? (");
    const gender = src.indexOf("<ReviewGenderFilter");
    expect(opener).toBeGreaterThan(-1);
    expect(gender).toBeGreaterThan(opener);
    // the ternary of the admin-only block is closed (at the filter-bar level) before the gender filter starts
    expect(src.slice(opener, gender)).toContain("\n          )}\n");
    expect(src.lastIndexOf("isDomainReviewerRole(userRole)", gender)).toBe(opener + "{!".length);
  });
});
