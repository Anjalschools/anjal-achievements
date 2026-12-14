import { NextRequest, NextResponse } from "next/server";
import { jsonInternalServerError } from "@/lib/api-safe-response";
import { getTrainingCertificatePayload } from "@/lib/partnerships/training-achievements-query";
import { checkPublicReadRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type RouteParams = { params: { id: string } };

export async function GET(request: NextRequest, { params }: RouteParams) {
  const limited = await checkPublicReadRateLimit(request, "/api/training-certificates");
  if (limited) return limited;

  try {
    const item = await getTrainingCertificatePayload(String(params.id || ""));
    if (!item) {
      return NextResponse.json({ error: "Training certificate not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, item });
  } catch (error) {
    console.error("[GET /api/training-certificates/[id]]", error);
    return jsonInternalServerError(error);
  }
}
