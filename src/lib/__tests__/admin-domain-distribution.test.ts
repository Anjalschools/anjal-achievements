import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import AchievementDomainCard from "@/components/admin/AchievementDomainCard";
import { buildDomainDistribution, domainGroupStage } from "@/lib/admin-domain-distribution";
import { REVIEW_DOMAINS } from "@/lib/achievement-review-domains";

const groups = [
  { _id: { reviewDomain: "math" }, count: 3 },
  { _id: { achievementType: "olympiad" }, count: 5 }, // derived -> talent
  { _id: { inferredField: "english" }, count: 2 }, // derived -> english
  { _id: { reviewDomain: "math", inferredField: "english" }, count: 1 }, // stored wins
  { _id: { reviewDomain: "history", inferredField: "english" }, count: 4 }, // unknown stored: not re-classified
  { _id: { inferredField: "other" }, count: 6 },
  { _id: null, count: 1 },
];

describe("admin domain distribution", () => {
  const { byDomain, domainStats } = buildDomainDistribution(groups);

  it("lists exactly the nine main domains, zeros included, in descending order", () => {
    expect(byDomain.map((r) => r.key).sort()).toEqual([...REVIEW_DOMAINS].sort());
    expect(byDomain.map((r) => r.count)).toEqual([5, 4, 2, 0, 0, 0, 0, 0, 0]);
    expect(byDomain.slice(0, 3).map((r) => r.key)).toEqual(["talent", "math", "english"]);
  });
  it("counts each achievement once; totals and percentages add up", () => {
    expect(domainStats).toEqual({
      total: 22,
      classified: 11,
      stored: 4,
      derived: 7,
      unclassified: 7,
      unknownStored: [{ key: "history", count: 4 }],
    });
    expect(byDomain.reduce((s, r) => s + r.count, 0)).toBe(domainStats.classified);
    expect(byDomain.reduce((s, r) => s + r.percent, 0)).toBeCloseTo(100, 0);
  });
  it("counts a stored reviewDomain as written, whatever the type or competition name would derive", () => {
    const evidence = [{ achievementType: "olympiad" }, { achievementType: "qudrat" }, { inferredField: "english" }];
    for (const reviewDomain of REVIEW_DOMAINS) {
      for (const other of evidence) {
        const result = buildDomainDistribution([{ _id: { ...other, reviewDomain }, count: 2 }]);
        expect(result.byDomain[0]).toMatchObject({ key: reviewDomain, count: 2 });
        expect(result.domainStats).toMatchObject({ stored: 2, derived: 0 });
      }
    }
  });
  it("is all zeros for an empty collection", () => {
    const empty = buildDomainDistribution([]);
    expect(empty.byDomain).toHaveLength(9);
    expect(empty.byDomain.every((r) => r.count === 0 && r.percent === 0)).toBe(true);
  });
  it("renders nine bars with count and percentage, and reports unknown values", () => {
    const html = renderToStaticMarkup(createElement(AchievementDomainCard, { rows: byDomain, stats: domainStats, isAr: true }));
    expect(html.match(/data-domain=/g)).toHaveLength(9);
    expect(html).toContain("الإرشاد الطلابي: 0 (0%)");
    expect(html).toContain("موهبة: 5 (45.5%)");
    expect(html).toContain("history (4)");
  });
  it("reads every year and writes nothing", () => {
    expect(Object.keys(domainGroupStage())).toEqual(["$group"]);
    const source = readFileSync(join(process.cwd(), "src/lib/admin-dashboard-stats.ts"), "utf8");
    expect(source).toContain("Achievement.aggregate([...scopeMatch, domainGroupStage()])");
    expect(source).not.toMatch(/updateOne|updateMany|insertMany|bulkWrite|\$out|\$merge/);
  });
});
