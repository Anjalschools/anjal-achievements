import { describe, expect, it, vi } from "vitest";
import {
  DOMAIN_DEFINITIONS,
  DOMAIN_REVIEWER_ROLES,
  REVIEWER_ROLE_LABELS,
  REVIEW_DOMAINS,
  domainsForReviewerRole,
  isDomainReviewerRole,
} from "@/lib/achievement-review-domains";
import { ADMIN_MANAGEABLE_ROLES, isAdminManageableRole } from "@/lib/admin-users-constants";
import { ROLE_OPTIONS_FOR_FORM, adminRoleBadgeClass, adminRoleLabel } from "@/lib/admin-users-ui-labels";
import { ROLE_DEFAULT_PERMISSIONS } from "@/lib/role-permissions";
import { normalizeAppRole } from "@/lib/app-role-scope-matrix";
import { getDefaultRouteByRole, getPostLoginDestination } from "@/lib/auth-default-route";
import { isAdminShellRole, isDomainReviewerAllowedAdminPath } from "@/lib/achievement-reviewer-roles";
import { roleRequiresStrongPassword } from "@/lib/strong-password-policy";
import { buildReviewerAccountSpecs } from "@/lib/domain-reviewer-seed";

vi.mock("server-only", () => ({}));

const EIGHT = [
  "englishReviewer", "scienceReviewer", "mathReviewer", "culturalArabicReviewer",
  "sportsReviewer", "technicalReviewer", "talentReviewer", "studentGuidanceReviewer",
] as const;

describe("the eight supervisor roles are present in every role map (no role is forgotten anywhere)", () => {
  it("single source: exactly these eight", () => {
    expect([...DOMAIN_REVIEWER_ROLES].sort()).toEqual([...EIGHT].sort());
  });

  it.each(EIGHT)("%s is wired everywhere", async (role) => {
    expect(isDomainReviewerRole(role)).toBe(true);
    expect(REVIEWER_ROLE_LABELS[role].ar && REVIEWER_ROLE_LABELS[role].en).toBeTruthy();
    expect(domainsForReviewerRole(role).length).toBeGreaterThan(0);
    // user management: the admin can assign it
    expect(isAdminManageableRole(role)).toBe(true);
    expect(ADMIN_MANAGEABLE_ROLES).toContain(role);
    expect(ROLE_OPTIONS_FOR_FORM.map((o) => o.value)).toContain(role);
    expect(adminRoleLabel(role, true)).not.toBe(role);
    expect(adminRoleBadgeClass(role)).not.toContain("bg-gray-100");
    // permissions + capability matrix
    expect(ROLE_DEFAULT_PERMISSIONS[role as keyof typeof ROLE_DEFAULT_PERMISSIONS]?.length).toBeGreaterThan(0);
    expect(normalizeAppRole(role)).toBe(role);
    // navigation + first landing page + admin shell access
    expect(getDefaultRouteByRole(role)).toBe("/admin/achievements/review");
    expect(getPostLoginDestination({ role })).toBe("/admin/achievements/review");
    expect(isAdminShellRole(role)).toBe(true);
    expect(isDomainReviewerAllowedAdminPath("/admin/achievements/review")).toBe(true);
    expect(isDomainReviewerAllowedAdminPath("/admin/users")).toBe(false);
    // strong password rule applies to every supervisor
    expect(roleRequiresStrongPassword(role)).toBe(true);
    // mongoose enum accepts it
    const User = (await import("@/models/User")).default;
    expect(User.schema.path("role")).toBeTruthy();
    expect((User.schema.path("role") as unknown as { enumValues: string[] }).enumValues).toContain(role);
  });

  it("all eight roles have IDENTICAL permissions (as approved)", () => {
    const sets = EIGHT.map((r) => JSON.stringify([...(ROLE_DEFAULT_PERMISSIONS[r as keyof typeof ROLE_DEFAULT_PERMISSIONS] ?? [])].sort()));
    expect(new Set(sets).size).toBe(1);
  });

  it("every one of the nine domains has exactly one supervisor, no domain is shared, unclassified has none", () => {
    expect(REVIEW_DOMAINS).toHaveLength(9);
    for (const d of REVIEW_DOMAINS) {
      const owners = EIGHT.filter((r) => domainsForReviewerRole(r).includes(d));
      expect(owners, d).toEqual([DOMAIN_DEFINITIONS[d].reviewer]);
    }
    expect(domainsForReviewerRole("unclassified")).toEqual([]);
    expect(domainsForReviewerRole("admin")).toEqual([]);
  });

  it("science and math are separate scopes (no implicit overlap)", () => {
    expect(domainsForReviewerRole("scienceReviewer")).toEqual(["science"]);
    expect(domainsForReviewerRole("mathReviewer")).toEqual(["math"]);
    expect(DOMAIN_DEFINITIONS.science.reviewer).not.toBe(DOMAIN_DEFINITIONS.math.reviewer);
  });

  it("seed specification (definition only, nothing is created): eight unique accounts with the agreed usernames", () => {
    const specs = buildReviewerAccountSpecs();
    expect(specs.map((s) => s.username).sort()).toEqual([
      "supervisor.culture", "supervisor.english", "supervisor.math", "supervisor.science",
      "supervisor.sports", "supervisor.studentGuidance", "supervisor.talent", "supervisor.technical",
    ]);
    for (const k of ["username", "email", "studentId"] as const) expect(new Set(specs.map((s) => s[k])).size).toBe(8);
  });

  it("the previous five roles keep their names and scopes (existing accounts keep working)", () => {
    expect(domainsForReviewerRole("englishReviewer")).toEqual(["english"]);
    expect(domainsForReviewerRole("technicalReviewer")).toEqual(["technical"]);
    expect(domainsForReviewerRole("sportsReviewer")).toEqual(["sportsArts"]);
    expect([...domainsForReviewerRole("culturalArabicReviewer")].sort()).toEqual(["arabic", "cultural"]);
  });
});
