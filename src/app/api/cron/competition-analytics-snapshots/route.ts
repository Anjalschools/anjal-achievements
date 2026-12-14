import { NextRequest, NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import {
  upsertCompetitionAnalyticsSnapshot,
} from "@/lib/competition/analytics/snapshot-engine";
import { rebuildCompetitionTrendHistory } from "@/lib/competition/analytics/trend-persistence";
import { verifyCompetitionSnapshotIntegrity } from "@/lib/competition/ops/snapshot-integrity";
import { logSnapshotGenerationIntel } from "@/lib/competition-intelligence-debug";
import { withCronLock } from "@/lib/resilience/cron-lock";
import { DEFAULT_CRON_TIMEOUT_MS, withTimeout } from "@/lib/resilience/query-safety";
import { rejectUnauthorizedCron } from "@/lib/service-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const JOB_KEY = "competition-analytics-snapshots";
const LOCK_TTL_MS = 110_000;

/**
 * Periodic competition intelligence snapshots.
 * Production scheduler: Render Cron Job only (not Vercel Cron).
 * Authorization: Bearer CRON_SECRET
 */
export async function GET(request: NextRequest) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  const locked = await withCronLock(JOB_KEY, LOCK_TTL_MS, "/api/cron/competition-analytics-snapshots", async () => {
    await connectDB();
    return withTimeout(JOB_KEY, DEFAULT_CRON_TIMEOUT_MS, async () => {
      const ref = new Date();
      const t0 = Date.now();
      const [daily, weekly, monthly] = await Promise.all([
        upsertCompetitionAnalyticsSnapshot("daily", ref),
        upsertCompetitionAnalyticsSnapshot("weekly", ref),
        upsertCompetitionAnalyticsSnapshot("monthly", ref),
      ]);
      const trendRows = await rebuildCompetitionTrendHistory(monthly.id);
      const ms = Date.now() - t0;
      const integrity = await verifyCompetitionSnapshotIntegrity();
      const payloadBytesTotal = integrity.snapshots.reduce((s, r) => s + r.payloadBytes, 0);

      logSnapshotGenerationIntel({
        granularity: "all",
        durationMs: ms,
        trendRows,
        trustStatus: integrity.ok ? "cron_ok" : "cron_integrity_warn",
      });

      console.info("[cron/competition-analytics-snapshots]", {
        ok: integrity.ok,
        durationMs: ms,
        trendRows,
        snapshotCount: integrity.snapshots.length,
        trendRecordCount: integrity.trendRecordCount,
        payloadBytesTotal,
        issues: integrity.issues.length ? integrity.issues : undefined,
      });

      return {
        ok: integrity.ok,
        daily,
        weekly,
        monthly,
        trendRows,
        durationMs: ms,
        integrity,
        observability: {
          snapshotGenerationMs: ms,
          payloadBytesTotal,
          trendRecordCount: integrity.trendRecordCount,
        },
      };
    });
  });

  if (!locked.ran) {
    return NextResponse.json(
      { ok: true, skipped: true, reason: locked.reason },
      { status: 202 }
    );
  }

  try {
    return NextResponse.json(locked.result);
  } catch (e) {
    console.error("[cron/competition-analytics-snapshots]", e);
    return NextResponse.json({ error: "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}
