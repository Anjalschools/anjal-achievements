import { NextRequest, NextResponse } from "next/server";
import { batchRecomputeAlumniReputation } from "@/lib/alumni/reputation-graph/recompute";
import { rejectUnauthorizedCron } from "@/lib/service-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Periodic reputation graph refresh — Authorization: Bearer CRON_SECRET
 */
export async function GET(request: NextRequest) {
  const unauthorized = rejectUnauthorizedCron(request);
  if (unauthorized) return unauthorized;

  try {
    const limit = Math.min(300, Math.max(10, Number(request.nextUrl.searchParams.get("limit")) || 80));
    const { updated } = await batchRecomputeAlumniReputation(limit);
    return NextResponse.json({ ok: true, updated });
  } catch (e) {
    console.error("[cron/alumni-reputation]", e);
    return NextResponse.json({ error: "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}
