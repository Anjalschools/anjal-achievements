import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Achievement from "@/models/Achievement";
import AchievementReviewDecision from "@/models/AchievementReviewDecision";
import { requireAchievementReviewer } from "@/lib/review-auth";
import { buildAdminAchievementListFilter } from "@/lib/adminAchievementListQuery";
import {
  REVIEW_DOMAINS,
  buildDomainMongoFilter,
  buildUnclassifiedMongoFilter,
} from "@/lib/achievement-review-domains";
import { buildReviewListFilters } from "@/lib/achievement-review-list-filters";
import { jsonInternalServerError } from "@/lib/api-safe-response";

export const dynamic = "force-dynamic";

const STATUS_TABS = ["pending", "needs_revision", "approved", "rejected"] as const;

/** Admin statistics: per main domain × status for a submission-date range, plus "not reviewed yet". */
export async function GET(request: NextRequest) {
  // All-domains statistics (all seven domains + unclassified) are ADMIN ONLY — the technical supervisor sees only the technical queue, never these. The role comes from the
  // trusted DB user (getCurrentDbUser inside the gate), never from the request. Domain reviewers are
  // denied by the gate itself (no opt-in); every other role, including the generic `supervisor`, is refused.
  const gate = await requireAchievementReviewer();
  if (!gate.ok) return gate.response;
  if (String(gate.user.role || "") !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await connectDB();
    const sp = request.nextUrl.searchParams;
    const range = buildReviewListFilters({ dateFrom: sp.get("dateFrom"), dateTo: sp.get("dateTo") });
    if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });

    const decidedIds = await AchievementReviewDecision.distinct("achievementId", {});
    const pendingFilter = buildAdminAchievementListFilter("pending");

    const rowFor = async (key: string, scope: Record<string, unknown>) => {
      const base = { $and: [scope, ...range.parts] };
      const counts = await Promise.all(
        STATUS_TABS.map((t) => Achievement.countDocuments({ $and: [base, buildAdminAchievementListFilter(t)] }))
      );
      const notReviewed = await Achievement.countDocuments({
        $and: [base, pendingFilter, { _id: { $nin: decidedIds } }],
      });
      return {
        domain: key,
        pending: counts[0],
        needs_revision: counts[1],
        approved: counts[2],
        rejected: counts[3],
        total: counts.reduce((a, b) => a + b, 0),
        notReviewedYet: notReviewed,
      };
    };

    const rows = await Promise.all([
      ...REVIEW_DOMAINS.map((d) => rowFor(d, buildDomainMongoFilter(d))),
      rowFor("unclassified", buildUnclassifiedMongoFilter()),
    ]);
    return NextResponse.json({ rows });
  } catch (e) {
    console.error("[GET review-stats]", e);
    return jsonInternalServerError(e);
  }
}
