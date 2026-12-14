/**
 * Bearer-secret authorization for machine endpoints (cron jobs, diagnostics).
 * Fails closed: an unset or short secret rejects every request.
 */
import { createHash, timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";

export const MIN_SERVICE_SECRET_LENGTH = 32;

const digest = (value: string): Buffer => createHash("sha256").update(value, "utf8").digest();

const hasValidBearer = (request: NextRequest, rawSecret: string | undefined): boolean => {
  const secret = rawSecret?.trim() ?? "";
  if (secret.length < MIN_SERVICE_SECRET_LENGTH) return false;
  const header = request.headers.get("authorization") ?? "";
  // Comparing fixed-length digests keeps the check constant-time for any header length.
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
};

/** `null` when the caller presented `CRON_SECRET`; otherwise the response to return. */
export const rejectUnauthorizedCron = (request: NextRequest): NextResponse | null => {
  const secret = process.env.CRON_SECRET;
  if (hasValidBearer(request, secret)) return null;
  if ((secret?.trim().length ?? 0) < MIN_SERVICE_SECRET_LENGTH) {
    console.warn("[cron] CRON_SECRET is missing or too short; request rejected");
  }
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
};

/**
 * `null` outside production, or when the caller presented `AUTH_HEALTH_TOKEN`.
 * Everyone else gets a plain 404, so the endpoint is indistinguishable from a missing one.
 */
export const rejectUnauthorizedDiagnostics = (request: NextRequest): NextResponse | null => {
  if (process.env.NODE_ENV !== "production") return null;
  if (hasValidBearer(request, process.env.AUTH_HEALTH_TOKEN)) return null;
  return NextResponse.json({ error: "Not found" }, { status: 404 });
};
