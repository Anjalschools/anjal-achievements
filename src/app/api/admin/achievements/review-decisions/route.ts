import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import AchievementReviewDecision from "@/models/AchievementReviewDecision";
import { requireAchievementReviewer } from "@/lib/review-auth";
import { requirePermission } from "@/lib/requirePermission";
import { PERMISSIONS } from "@/constants/permissions";
import { isDomainReviewerRole } from "@/lib/achievement-review-domains";
import { findOrphanReviewDecisions } from "@/lib/achievement-review-decisions";
import { jsonInternalServerError } from "@/lib/api-safe-response";

export const dynamic = "force-dynamic";

/** Read-only audit trail of review decisions. Admin / users with audit permission only. */
export async function GET(request: NextRequest) {
  // Domain reviewers are denied by the gate (no opt-in).
  const gate = await requireAchievementReviewer();
  if (!gate.ok) return gate.response;
  const role = String(gate.user.role || "");
  const allowed =
    role === "admin" || (await requirePermission(gate.user as never, PERMISSIONS.auditLogView));
  if (!allowed || isDomainReviewerRole(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await connectDB();
    const sp = request.nextUrl.searchParams;
    if (sp.get("orphans") === "1") {
      return NextResponse.json({ orphans: await findOrphanReviewDecisions() });
    }
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") || "30", 10) || 30));

    const filter: Record<string, unknown> = {};
    const achievementId = (sp.get("achievementId") || "").trim();
    if (achievementId) {
      if (!mongoose.Types.ObjectId.isValid(achievementId)) {
        return NextResponse.json({ error: "Invalid achievementId" }, { status: 400 });
      }
      filter.achievementId = new mongoose.Types.ObjectId(achievementId);
    }
    const reviewerRole = (sp.get("reviewerRole") || "").trim();
    if (reviewerRole) filter.reviewerRole = reviewerRole;
    const domainQ = (sp.get("domain") || "").trim();
    if (domainQ) filter.achievementDomain = domainQ;
    const subQ = (sp.get("subcategory") || "").trim();
    if (subQ) filter.achievementSubcategory = subQ;
    const decision = (sp.get("decision") || "").trim();
    if (decision) filter.decision = decision;

    const [total, rows] = await Promise.all([
      AchievementReviewDecision.countDocuments(filter),
      AchievementReviewDecision.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return NextResponse.json({
      total,
      page,
      limit,
      items: rows.map((d) => ({
        id: String(d._id),
        achievementId: String(d.achievementId),
        decision: d.decision,
        reviewerId: String(d.reviewerId),
        reviewerName: d.reviewerName || "",
        reviewerRole: d.reviewerRole,
        reviewerDomains: d.reviewerDomains || [],
        achievementDomain: d.achievementDomain || null,
        achievementSubcategory: d.achievementSubcategory || null,
        note: d.note || "",
        previousStatus: d.previousStatus || "",
        newStatus: d.newStatus || "",
        outcome: d.outcome || "recorded",
        voidsDecisionId: d.voidsDecisionId ? String(d.voidsDecisionId) : null,
        createdAt: d.createdAt,
      })),
    });
  } catch (e) {
    console.error("[GET review-decisions]", e);
    return jsonInternalServerError(e);
  }
}
