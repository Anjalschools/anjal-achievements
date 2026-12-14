import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB, { pingMongo } from "@/lib/mongodb";
import { rejectUnauthorizedDiagnostics } from "@/lib/service-auth";

export const runtime = "nodejs";
// Without this the production build prerenders the anonymous 404 and the token never works.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = rejectUnauthorizedDiagnostics(request);
  if (denied) return denied;

  let ping = false;
  try {
    await connectDB();
    ping = await pingMongo();
  } catch {
    ping = false;
  }

  return NextResponse.json({
    ok: ping,
    readyState: mongoose.connection.readyState,
    nodeEnv: process.env.NODE_ENV ?? null,
    ping,
  });
}
