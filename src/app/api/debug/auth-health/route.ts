import { NextRequest, NextResponse } from "next/server";
import { rejectUnauthorizedDiagnostics } from "@/lib/service-auth";

export const runtime = "nodejs";
// Without this the production build prerenders the anonymous 404 and the token never works.
export const dynamic = "force-dynamic";

/**
 * Production: requires `Authorization: Bearer <AUTH_HEALTH_TOKEN>`, else 404.
 * Reports presence flags only, never values.
 */
export async function GET(request: NextRequest) {
  const denied = rejectUnauthorizedDiagnostics(request);
  if (denied) return denied;

  const hasMongoUri = Boolean(process.env.MONGODB_URI?.trim());
  const hasNextAuthSecret = Boolean(process.env.NEXTAUTH_SECRET?.trim());
  const hasNextAuthUrl = Boolean(process.env.NEXTAUTH_URL?.trim());

  return NextResponse.json({
    ok: true,
    hasNextAuthSecret,
    hasNextAuthUrl,
    hasMongoUri,
    nodeEnv: process.env.NODE_ENV ?? null,
  });
}
