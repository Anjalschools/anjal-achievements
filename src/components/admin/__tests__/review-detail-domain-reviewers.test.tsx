import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AdminAchievementReviewActions from "@/components/admin/AdminAchievementReviewActions";
import {
  canOpenReviewDetailScreen,
  getReviewDetailCapabilities,
} from "@/lib/admin-review-detail-access";
import { DOMAIN_REVIEWER_ROLES } from "@/lib/achievement-review-domains";
import type { AdminAchievementReviewListRow } from "@/types/admin-achievement-review";

const row = (over: Partial<AdminAchievementReviewListRow>): AdminAchievementReviewListRow =>
  ({
    id: "a1",
    status: "pending_review",
    approvalStatus: "pending",
    isFeatured: false,
    ...over,
  }) as AdminAchievementReviewListRow;

const render = (role: string, r: AdminAchievementReviewListRow) =>
  renderToStaticMarkup(
    <AdminAchievementReviewActions
      row={r}
      locale="en"
      userRole={role}
      busyId={null}
      onPatch={vi.fn()}
      onOpenConfirm={vi.fn()}
      onOpenRevision={vi.fn()}
      onOpenReject={vi.fn()}
      onOpenDelete={vi.fn()}
    />
  );

describe("review detail screen — role gate", () => {
  it("allows the eight domain reviewer roles and the legacy roles", () => {
    expect(DOMAIN_REVIEWER_ROLES).toHaveLength(8);
    for (const role of DOMAIN_REVIEWER_ROLES) expect(canOpenReviewDetailScreen(role)).toBe(true);
    for (const role of ["admin", "supervisor", "schoolAdmin", "teacher", "judge"]) {
      expect(canOpenReviewDetailScreen(role)).toBe(true);
    }
  });

  it("denies students, alumni, unknown and empty roles", () => {
    for (const role of ["student", "alumni", "parent", "reviewer", "", undefined, null, 5]) {
      expect(canOpenReviewDetailScreen(role)).toBe(false);
    }
  });
});

describe("review detail screen — capabilities", () => {
  it("domain reviewers do not get admin-only blocks", () => {
    for (const role of DOMAIN_REVIEWER_ROLES) {
      const c = getReviewDetailCapabilities(role);
      expect(c).toMatchObject({
        domainReviewer: true,
        showAdminEdit: false,
        showVisibilityCard: false,
        showAdminWorkflowCard: false,
        showAiTools: false,
      });
    }
  });

  it("admin keeps every block", () => {
    expect(getReviewDetailCapabilities("admin")).toEqual({
      domainReviewer: false,
      showAdminEdit: true,
      showVisibilityCard: true,
      showAdminWorkflowCard: true,
      showAiTools: true,
    });
  });
});

describe("review actions — per role controls", () => {
  it.each([...DOMAIN_REVIEWER_ROLES])("%s sees approve / revision / reject only", (role) => {
    for (const status of ["pending", "pending_review", "needs_revision"]) {
      const html = render(role, row({ status, approvalStatus: status === "needs_revision" ? "needs_revision" : "pending" }));
      expect(html).toContain("Approve");
      expect(html).toContain("Needs revision");
      expect(html).toContain("Reject");
      expect(html).not.toContain("Delete");
      expect(html).not.toContain("judge");
      expect(html).not.toContain("Principal");
      expect(html).not.toContain("Supervisor sign-off");
      expect(html).not.toContain("Feature");
    }
  });

  it("domain reviewers get no controls on decided records (approved / rejected / featured)", () => {
    for (const role of DOMAIN_REVIEWER_ROLES) {
      for (const [status, approvalStatus] of [
        ["approved", "approved"],
        ["rejected", "rejected"],
        ["approved", "featured"],
      ] as const) {
        const html = render(role, row({ status, approvalStatus, isFeatured: approvalStatus === "featured" }));
        expect(html).not.toContain("<button");
      }
    }
  });

  it("admin behaviour is unchanged (delete, sign-offs, feature, reopen)", () => {
    expect(render("admin", row({}))).toContain("Delete");
    const approved = render("admin", row({ status: "approved", approvalStatus: "approved" }));
    for (const t of ["Principal sign-off", "Supervisor sign-off", "Feature", "Back to pending", "Delete"]) {
      expect(approved).toContain(t);
    }
    expect(render("admin", row({ status: "rejected", approvalStatus: "rejected" }))).toContain("Approve");
  });

  it("judge keeps the judge-only approval", () => {
    expect(render("judge", row({}))).toContain("Approve (judge)");
  });
});
