import { NextRequest, NextResponse } from "next/server";
import { upsertAlumniAnalyticsSnapshot } from "@/lib/alumni/analytics/snapshot-engine";
import { rejectUnauthorizedCron } from "@/lib/service-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Periodic alumni analytics snapshots.
 * Production scheduler: Render Cron Job only (not Vercel Cron).
 * Authorization: Bearer CRON_SECRET
 */
export async function GET(request: NextRequest) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  try {
    const ref = new Date();
    const [daily, weekly, monthly] = await Promise.all([
      upsertAlumniAnalyticsSnapshot("daily", ref),
      upsertAlumniAnalyticsSnapshot("weekly", ref),
      upsertAlumniAnalyticsSnapshot("monthly", ref),
    ]);
    return NextResponse.json({ ok: true, daily, weekly, monthly });
  } catch (e) {
    console.error("[cron/alumni-analytics-snapshots]", e);
    return NextResponse.json({ error: "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}
