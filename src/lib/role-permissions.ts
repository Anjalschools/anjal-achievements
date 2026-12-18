import type { AppRole } from "@/lib/app-role-scope-matrix";
import { ALL_PERMISSIONS, PERMISSIONS, type PermissionKey } from "@/constants/permissions";

/** Domain reviewers: review actions only (no create/edit/users/reports/analytics/feature). */
const DOMAIN_REVIEWER_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.dashboardView,
  PERMISSIONS.achievementsView,
  PERMISSIONS.achievementsReview,
  PERMISSIONS.achievementsApprove,
  PERMISSIONS.achievementsRequestRevision,
  PERMISSIONS.achievementsReject,
];

export const ROLE_DEFAULT_PERMISSIONS: Record<AppRole, PermissionKey[]> = {
  student: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.achievementsView,
    PERMISSIONS.achievementsCreate,
  ],
  admin: [...ALL_PERMISSIONS],
  supervisor: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.achievementsView,
    PERMISSIONS.achievementsCreateAdmin,
    PERMISSIONS.achievementsReview,
    PERMISSIONS.achievementsApprove,
    PERMISSIONS.achievementsRequestRevision,
    PERMISSIONS.achievementsReject,
    PERMISSIONS.achievementsFeature,
    PERMISSIONS.reportsView,
    PERMISSIONS.analyticsView,
    PERMISSIONS.usersManage,
    PERMISSIONS.auditLogView,
    PERMISSIONS.contactMessagesManage,
    PERMISSIONS.accessMatrixView,
  ],
  schoolAdmin: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.achievementsView,
    PERMISSIONS.achievementsCreateAdmin,
    PERMISSIONS.achievementsReview,
    PERMISSIONS.achievementsApprove,
    PERMISSIONS.achievementsRequestRevision,
    PERMISSIONS.achievementsReject,
    PERMISSIONS.achievementsFeature,
    PERMISSIONS.reportsView,
    PERMISSIONS.analyticsView,
    PERMISSIONS.contactMessagesManage,
    PERMISSIONS.accessMatrixView,
  ],
  teacher: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.achievementsView,
    PERMISSIONS.achievementsCreateAdmin,
    PERMISSIONS.achievementsReview,
    PERMISSIONS.achievementsApprove,
    PERMISSIONS.achievementsRequestRevision,
    PERMISSIONS.achievementsReject,
    PERMISSIONS.reportsView,
    PERMISSIONS.contactMessagesManage,
    PERMISSIONS.accessMatrixView,
  ],
  judge: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.achievementsView,
    PERMISSIONS.achievementsReview,
    PERMISSIONS.achievementsApprove,
    PERMISSIONS.achievementsRequestRevision,
    PERMISSIONS.achievementsReject,
    PERMISSIONS.accessMatrixView,
  ],
  alumniAdmin: [PERMISSIONS.dashboardView],
  partnershipSupervisor: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.partnershipsView,
    PERMISSIONS.partnershipsManage,
    PERMISSIONS.partnershipsApproveStudents,
    PERMISSIONS.partnershipsSendMessages,
    PERMISSIONS.partnershipsManageOrganizations,
  ],
  sportsReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  culturalArabicReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  englishReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  scienceReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  technicalReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  mathReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  talentReviewer: DOMAIN_REVIEWER_PERMISSIONS,
  studentGuidanceReviewer: DOMAIN_REVIEWER_PERMISSIONS,
};

export const getRolePermissions = (
  role: string | null | undefined,
  rolePermissionOverrides?: Partial<Record<AppRole, PermissionKey[]>>
): PermissionKey[] => {
  const r = String(role || "") as AppRole;
  const defaults = ROLE_DEFAULT_PERMISSIONS[r] || [];
  const override = rolePermissionOverrides?.[r];
  return Array.from(new Set((override && Array.isArray(override) ? override : defaults) as PermissionKey[]));
};

