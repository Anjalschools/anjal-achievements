import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookies } from "@/lib/session-token";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const response = NextResponse.json(
    { message: "Logout successful" },
    { status: 200 }
  );

  clearSessionCookies(response.cookies);

  return response;
}
