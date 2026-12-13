import { cookies } from "next/headers";
import connectDB, { logDbReadyState } from "@/lib/mongodb";
import User from "@/models/User";
import mongoose from "mongoose";
import { perfElapsed, perfLog, perfNow } from "@/lib/perf-debug";
import { getCachedDbUser, setCachedDbUser } from "@/lib/auth-session-cache";
import {
  isSessionSecretConfigured,
  SESSION_COOKIE_NAME,
  sessionMatchesPasswordHash,
  verifySessionToken,
} from "@/lib/session-token";

export interface SessionUser {
  id: string;
  email: string;
  fullName?: string;
  role?: string;
}

const dbFailLog = (phase: string, error: unknown) => {
  const err = error instanceof Error ? error : new Error(String(error));
  const code = (error as NodeJS.ErrnoException)?.code;
  console.error("[auth:session:db_failed]", {
    phase,
    message: err.message,
    errorName: err.name,
    errorCode: code ?? undefined,
    stack: err.stack,
    readyState: mongoose.connection.readyState,
  });
};

type CachedSession = { user: Record<string, unknown>; passwordHash: string };

/**
 * Get the current user from the signed session cookie.
 * Returns a lean user record (no Mongoose document overhead, no passwordHash) or null.
 * Only active accounts with an unexpired session matching their current password pass.
 */
export async function getCurrentDbUser() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    perfLog("auth:session:start", { hasSession: Boolean(token) });

    if (!token) return null;
    if (!isSessionSecretConfigured()) {
      console.error("[auth:session:misconfigured] NEXTAUTH_SECRET is missing or too short");
      return null;
    }

    const session = verifySessionToken(token);
    if (!session || !mongoose.Types.ObjectId.isValid(session.sub)) {
      perfLog("auth:session:rejected");
      return null;
    }

    const ck = `id:${session.sub}`;
    const hit = getCachedDbUser(ck) as CachedSession | undefined;
    // On a mismatch fall through to the database: the password may have just changed.
    if (hit && sessionMatchesPasswordHash(session.pv, hit.passwordHash)) {
      perfLog("auth:session:cacheHit", { key: "id" });
      return hit.user as unknown as InstanceType<typeof User>;
    }

    try {
      await connectDB();
      logDbReadyState("auth_session");
    } catch (error) {
      dbFailLog("connect", error);
      return null;
    }

    try {
      const t1 = perfNow();
      const row = await User.findById(session.sub).select("+passwordHash -__v").lean();
      perfElapsed("auth:session:userLookupById", t1);
      if (!row) return null;

      const { passwordHash, ...user } = row as unknown as Record<string, unknown>;
      const hash = String(passwordHash || "");
      if (user.status !== "active" || !sessionMatchesPasswordHash(session.pv, hash)) {
        perfLog("auth:session:revoked");
        return null;
      }
      setCachedDbUser(ck, { user, passwordHash: hash });
      return user as unknown as InstanceType<typeof User>;
    } catch (error) {
      dbFailLog("findById", error);
      return null;
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    console.error("[auth:session:decode_failed]", {
      message: err.message,
      stack: err.stack,
      nodeEnv: process.env.NODE_ENV ?? "(unset)",
    });
    return null;
  }
}
