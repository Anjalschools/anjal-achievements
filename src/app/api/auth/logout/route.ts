import { NextRequest, NextResponse } from "next/server";
import { revokeSessionToken } from "@/lib/auth";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/session-token";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const response = NextResponse.json(
    { message: "Logout successful" },
    { status: 200 }
  );

  try {
    await revokeSessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  } catch (error) {
    // Still sign this browser out; the token itself then lives until it expires.
    console.error("[logout:revoke_failed]", error instanceof Error ? error.message : "unknown");
  }
  clearSessionCookies(response.cookies);

  return response;
}
