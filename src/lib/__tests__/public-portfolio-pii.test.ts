import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { buildPublicPortfolioProfileExtras } from "@/lib/student-portfolio-content";

const EMAIL = "student.private@example.test";
const PHONE = "+966500000000";
const content = (flags?: { showEmail?: boolean; showPhone?: boolean }) =>
  ({ bio: "Hello", technicalSkills: ["JS"], portfolioContact: flags ?? {} }) as any;

describe("public portfolio contact data", () => {
  it("never emits email/phone by default or when the student did not opt in", () => {
    for (const c of [content(), content({ showEmail: false, showPhone: false }), undefined]) {
      const out = buildPublicPortfolioProfileExtras(c as any, EMAIL, PHONE);
      const json = JSON.stringify(out);
      expect(json).not.toContain(EMAIL);
      expect(json).not.toContain(PHONE);
      expect(out?.contactEmail ?? null).toBeNull();
      expect(out?.contactPhone ?? null).toBeNull();
    }
  });
  it("emits only the field the student explicitly enabled", () => {
    const e = buildPublicPortfolioProfileExtras(content({ showEmail: true }), EMAIL, PHONE);
    expect(e?.contactEmail).toBe(EMAIL);
    expect(e?.contactPhone).toBeNull();
    const p = buildPublicPortfolioProfileExtras(content({ showPhone: true }), EMAIL, PHONE);
    expect(p?.contactPhone).toBe(PHONE);
    expect(p?.contactEmail).toBeNull();
  });
});

describe("public portfolio service response shape (static)", () => {
  const src = readFileSync(join(process.cwd(), "src/lib/public-portfolio-service.ts"), "utf8");
  const start = src.indexOf("    ok: true,\n    branding,");
  const returned = src.slice(start, src.indexOf("    portfolioUrl,", start) + 20);

  it("found the success payload literal", () => {
    expect(start).toBeGreaterThan(0);
  });
  it("returns no raw identity or contact keys at any level of the payload literal", () => {
    for (const forbidden of [/\bemail\b/i, /\bphone\b/i, /\b_id\b/, /\buserId\b/, /\bstudentId\b/, /\bpasswordHash\b/, /publicPortfolioToken/]) {
      expect(returned).not.toMatch(forbidden);
    }
  });
  it("achievement items are built from an explicit allowlisted type with no personal ids", () => {
    const t = /export type PublicPortfolioAchievementItem = \{([\s\S]*?)\n\};/.exec(src)?.[1] ?? "";
    expect(t).toContain("certificateVerificationPath");
    for (const forbidden of [/email/i, /phone/i, /userId/, /studentId/, /parent/i]) expect(t).not.toMatch(forbidden);
  });
  it("evidence items expose only opaque refs, never storage keys or urls", () => {
    const e = readFileSync(join(process.cwd(), "src/lib/portfolio/portfolio-evidence-types.ts"), "utf8");
    const body = /export type PublicPortfolioEvidenceItem = \{([\s\S]*?)\n\};/.exec(e)?.[1] ?? "";
    expect(body).toContain("ref: string");
    expect(body).not.toMatch(/url|key|storage/i);
  });
  it("career extension type has no contact fields", () => {
    const c = readFileSync(join(process.cwd(), "src/lib/career/public-career-portfolio-extension.ts"), "utf8");
    const body = /export type PublicCareerPortfolioExtension = \{([\s\S]*?)\n\};/.exec(c)?.[1] ?? "";
    expect(body).not.toMatch(/email|phone|studentId|userId/i);
  });
  it("keeps the sharing checks and the QR/verification path", () => {
    expect(src).toMatch(/publicPortfolioTokensEqual\(storedToken, token\)/);
    expect(src).toMatch(/publicPortfolioAchievementMatch\(userId\)/);
    expect(src).toMatch(/certificateVerificationPath/);
  });
});
