/**
 * One-time environment validation at Node startup (instrumentation).
 * This app uses its own signed cookie sessions, not NextAuth. NEXTAUTH_SECRET is the signing
 * secret for those sessions (see session-token.ts); without it nobody can sign in.
 */

const stripTrailingSlash = (s: string): string => s.replace(/\/$/, "");

declare global {
  // eslint-disable-next-line no-var
  var __stEnvCheckRan: boolean | undefined;
}

export const runEnvCheckOnce = (): void => {
  if (globalThis.__stEnvCheckRan) return;
  globalThis.__stEnvCheckRan = true;

  const hasMongoUri = Boolean(process.env.MONGODB_URI?.trim());
  const hasNextAuthSecret = Boolean(process.env.NEXTAUTH_SECRET?.trim());
  const hasNextAuthUrl = Boolean(process.env.NEXTAUTH_URL?.trim());
  const rawUrl = process.env.NEXTAUTH_URL?.trim() || "";
  const nextAuthUrl = rawUrl ? stripTrailingSlash(rawUrl) : "(unset)";

  console.log("[env-check]", {
    hasNextAuthSecret,
    hasNextAuthUrl,
    hasMongoUri,
    nextAuthUrl: nextAuthUrl === "(unset)" ? "(unset)" : nextAuthUrl,
    nodeEnv: process.env.NODE_ENV ?? "(unset)",
  });

  if (!hasMongoUri) {
    throw new Error("[env-check] MONGODB_URI is required");
  }

  if ((process.env.NEXTAUTH_SECRET?.trim().length ?? 0) < 32) {
    console.error(
      "[env-check] NEXTAUTH_SECRET must be set (at least 32 characters); sign-in is disabled until it is"
    );
  }

  /** Misconfiguration: NextAuth-style URL without secret (would break real NextAuth; harmless for cookie-only app) */
  if (hasNextAuthUrl && !hasNextAuthSecret) {
    throw new Error(
      "[env-check] NEXTAUTH_URL is set but NEXTAUTH_SECRET is missing — remove NEXTAUTH_URL or set NEXTAUTH_SECRET"
    );
  }
};
