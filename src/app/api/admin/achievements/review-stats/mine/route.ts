import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Achievement from "@/models/Achievement";
import AchievementReviewDecision from "@/models/AchievementReviewDecision";
import { requireAchievementReviewer } from "@/lib/review-auth";
import { buildAdminAchievementListFilter } from "@/lib/adminAchievementListQuery";
import { buildAchievementAccessFilter } from "@/lib/achievement-scope-filter";
import { isDomainReviewerRole } from "@/lib/achievement-review-domains";
import { buildReviewListFilters } from "@/lib/achievement-review-list-filters";
import { jsonInternalServerError } from "@/lib/api-safe-response";

export const dynamic = "force-dynamic";

const STATUS_TABS = ["pending", "needs_revision", "approved", "rejected"] as const;

/**
 * A supervisor's OWN statistics. The scope comes from the DB-derived role of the account through the same
 * `buildAchievementAccessFilter` the review list uses, so these numbers always equal what the list shows.
 * Nothing is read from the request except an optional submission-date range. Admins use `review-stats`.
 */
export async function GET(request: NextRequest) {
  const gate = await requireAchievementReviewer({ allowDomainReviewer: true });
  if (!gate.ok) return gate.response;
  if (!isDomainReviewerRole(gate.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await connectDB();
    const scope = await buildAchievementAccessFilter(gate.user);
    if (!scope) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const sp = request.nextUrl.searchParams;
    const range = buildReviewListFilters({
      dateFrom: sp.get("dateFrom"),
      dateTo: sp.get("dateTo"),
      viewerIsDomainReviewer: true,
    });
    if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });

    const base = { $and: [scope, ...range.parts] };
    const counts = await Promise.all(
      STATUS_TABS.map((t) => Achievement.countDocuments({ $and: [base, buildAdminAchievementListFilter(t)] }))
    );
    const decidedIds = await AchievementReviewDecision.distinct("achievementId", {});
    const notReviewedYet = await Achievement.countDocuments({
      $and: [base, buildAdminAchievementListFilter("pending"), { _id: { $nin: decidedIds } }],
    });
    const decidedByMe = await AchievementReviewDecision.countDocuments({ reviewerId: gate.user._id });

    return NextResponse.json({
      pending: counts[0],
      needs_revision: counts[1],
      approved: counts[2],
      rejected: counts[3],
      total: counts.reduce((a, b) => a + b, 0),
      notReviewedYet,
      decidedByMe,
    });
  } catch (e) {
    console.error("[GET review-stats/mine]", e);
    return jsonInternalServerError(e);
  }
}
