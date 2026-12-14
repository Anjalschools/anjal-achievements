import { NextRequest, NextResponse } from "next/server";
import { runAlumniAutomationCycle } from "@/lib/alumni/automation/run-scheduled-scan";
import { rejectUnauthorizedCron } from "@/lib/service-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Worker endpoint — call from Vercel Cron / Cloud Scheduler with Authorization: Bearer CRON_SECRET.
 * Processes queued jobs + lightweight lifecycle scans (queue-ready; swap body for BullMQ consumer later).
 */
export async function GET(request: NextRequest) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  try {
    const limit = Math.min(100, Math.max(5, Number(request.nextUrl.searchParams.get("limit")) || 25));
    const result = await runAlumniAutomationCycle(limit);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    console.error("[cron/alumni-automation]", e);
    return NextResponse.json({ error: "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}
