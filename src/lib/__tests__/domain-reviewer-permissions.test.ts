import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/constants/permissions";
import { ROLE_DEFAULT_PERMISSIONS } from "@/lib/role-permissions";
import { APP_ROLE_MATRIX, canAccessAdminPath, roleHasCapability } from "@/lib/app-role-scope-matrix";
import { DOMAIN_REVIEWER_ROLES } from "@/lib/achievement-review-domains";
import { getDefaultRouteByRole, getPostLoginDestination } from "@/lib/auth-default-route";
import { isAdminShellRole, isDomainReviewerAllowedAdminPath } from "@/lib/achievement-reviewer-roles";
import { isAdminManageableRole } from "@/lib/admin-users-constants";
import AchievementReviewDecision from "@/models/AchievementReviewDecision";

describe("domain reviewer permissions", () => {
  it.each(DOMAIN_REVIEWER_ROLES)("%s has review actions only", (role) => {
    const perms = ROLE_DEFAULT_PERMISSIONS[role];
    for (const p of [
      PERMISSIONS.achievementsReview,
      PERMISSIONS.achievementsApprove,
      PERMISSIONS.achievementsRequestRevision,
      PERMISSIONS.achievementsReject,
    ]) {
      expect(perms).toContain(p);
    }
    for (const p of [
      PERMISSIONS.usersManage,
      PERMISSIONS.achievementsCreate,
      PERMISSIONS.achievementsCreateAdmin,
      PERMISSIONS.achievementsFeature,
      PERMISSIONS.settingsManage,
      PERMISSIONS.auditLogView,
      PERMISSIONS.reportsView,
      PERMISSIONS.analyticsView,
    ]) {
      expect(perms).not.toContain(p);
    }
    for (const cap of ["userManagement", "adminAddAchievement", "reports", "advancedAnalytics", "auditLog", "platformSettings", "featureAchievements", "letterRequests", "contactMessages"] as const) {
      expect(roleHasCapability(role, cap)).toBe(false);
    }
    expect(APP_ROLE_MATRIX[role].scopeMode).toBe("scoped");
  });

  it("opens the admin shell, but only the review pages", () => {
    for (const role of DOMAIN_REVIEWER_ROLES) {
      expect(isAdminShellRole(role)).toBe(true);
      expect(canAccessAdminPath(role, "/admin/achievements/review")).toBe(true);
      expect(canAccessAdminPath(role, "/admin/users")).toBe(false);
      expect(canAccessAdminPath(role, "/admin/achievements/add")).toBe(false);
      expect(canAccessAdminPath(role, "/admin/audit-log")).toBe(false);
      expect(canAccessAdminPath(role, "/admin/settings")).toBe(false);
      expect(getDefaultRouteByRole(role)).toBe("/admin/achievements/review");
      expect(getPostLoginDestination({ role })).toBe("/admin/achievements/review");
    }
    expect(isDomainReviewerAllowedAdminPath("/admin/achievements/review/abc")).toBe(true);
    expect(isDomainReviewerAllowedAdminPath("/admin/achievements/reports")).toBe(false);
    expect(isDomainReviewerAllowedAdminPath("/admin/dashboard")).toBe(false);
  });

  it("admins can assign the new roles; existing role behaviour is unchanged", () => {
    for (const role of DOMAIN_REVIEWER_ROLES) expect(isAdminManageableRole(role)).toBe(true);
    expect(getDefaultRouteByRole("admin")).toBe("/admin/dashboard");
    expect(getDefaultRouteByRole("student")).toBe("/dashboard");
    expect(getDefaultRouteByRole("partnershipSupervisor")).toBe("/admin/partnerships");
    expect(roleHasCapability("admin", "userManagement")).toBe(true);
    expect(roleHasCapability("supervisor", "reviewAchievements")).toBe(true);
    expect(roleHasCapability("schoolAdmin", "featureAchievements")).toBe(true);
    expect(ROLE_DEFAULT_PERMISSIONS.supervisor).toContain(PERMISSIONS.usersManage);
  });
});

describe("review decision audit trail is append-only", () => {
  it.each([
    () => AchievementReviewDecision.updateOne({}, { $set: { note: "x" } }).exec(),
    () => AchievementReviewDecision.updateMany({}, { $set: { note: "x" } }).exec(),
    () => AchievementReviewDecision.findOneAndUpdate({}, { $set: { note: "x" } }).exec(),
    () => AchievementReviewDecision.deleteOne({}).exec(),
    () => AchievementReviewDecision.deleteMany({}).exec(),
    () => AchievementReviewDecision.findOneAndDelete({}).exec(),
    () => AchievementReviewDecision.replaceOne({}, {}).exec(),
  ])("blocks mutation #%#", async (op) => {
    await expect(op()).rejects.toThrow(/append-only/);
  });

  it("blocks re-saving an existing row", async () => {
    const doc = new AchievementReviewDecision({
      achievementId: "507f1f77bcf86cd799439011",
      decision: "approve",
      reviewerId: "507f1f77bcf86cd799439012",
      reviewerRole: "admin",
    });
    doc.isNew = false;
    await expect(doc.save()).rejects.toThrow(/append-only/);
  });
});
