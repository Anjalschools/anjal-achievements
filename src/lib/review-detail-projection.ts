/**
 * Allow-list of achievement fields a domain reviewer (sports / cultural-Arabic / English / science
 * supervisor) may receive from the review detail endpoint. Anything not listed is dropped — in
 * particular certificate secrets (verification token, snapshot, superseded tokens, ids), storage
 * ids, approver/locker user ids, the student's private snapshot and internal admin notes.
 * Admin and the other staff roles keep their existing full response.
 */
export const DOMAIN_REVIEWER_ACHIEVEMENT_FIELDS = [
  "_id",
  "achievementType",
  "achievementCategory",
  "reviewDomain",
  "reviewSubcategory",
  "achievementClassification",
  "achievementName",
  "nameAr",
  "nameEn",
  "customAchievementName",
  "achievementLevel",
  "participationType",
  "teamRole",
  "resultType",
  "resultValue",
  "medalType",
  "rank",
  "nominationText",
  "specialAwardText",
  "recognitionText",
  "otherResultText",
  "programName",
  "customProgramName",
  "competitionName",
  "customCompetitionName",
  "exhibitionName",
  "customExhibitionName",
  "olympiadMeeting",
  "olympiadField",
  "excellenceProgramName",
  "customExcellenceProgramName",
  "qudratScore",
  "mawhibaAnnualRank",
  "mawhibaAnnualSubject",
  "giftedDiscoveryScore",
  "standardizedTest",
  "inferredField",
  "score",
  "scoreBreakdown",
  "title",
  "description",
  "domain",
  "competition",
  "organization",
  "date",
  "level",
  "position",
  "image",
  "attachments",
  "status",
  "isFeatured",
  "featured",
  "approved",
  "reviewedAt",
  "reviewNote",
  "aiReviewStatus",
  "aiFlags",
  "aiSummary",
  "aiConfidence",
  "aiSuggestedAction",
  "aiReviewedAt",
  "achievementYear",
  "activityYear",
  "academicYear",
  "academicYearLabel",
  "competitionEdition",
  "evidenceUrl",
  "evidenceFileName",
  "evidenceRequiredMode",
  "verificationStatus",
  "verificationSummary",
  "evidenceExtractedData",
  "evidenceMatchStatus",
  "requiresCommitteeReview",
  "pendingReReview",
  "lastStudentEditAt",
  "editVersion",
  "changedFields",
  "adminAttachmentAiReview",
  "adminDuplicateMarked",
  "workflowState",
  "createdAt",
  "updatedAt",
] as const;

const ALLOWED = new Set<string>(DOMAIN_REVIEWER_ACHIEVEMENT_FIELDS);

export const projectAchievementForDomainReviewer = (a: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const k of DOMAIN_REVIEWER_ACHIEVEMENT_FIELDS) {
    if (a[k] !== undefined) out[k] = a[k];
  }
  // Review comments: keep the conversation, drop author user ids.
  if (Array.isArray(a.reviewComments)) {
    out.reviewComments = (a.reviewComments as Array<Record<string, unknown>>).map((c) => ({
      authorRole: c.authorRole,
      message: c.message,
      type: c.type,
      createdAt: c.createdAt,
    }));
  }
  return out;
};

export const isAllowedDomainReviewerField = (k: string): boolean => ALLOWED.has(k);
