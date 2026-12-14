/**
 * Signed, expiring session token (HMAC-SHA256) carried in one httpOnly cookie.
 *
 * The signing key is derived from NEXTAUTH_SECRET. Without a usable secret nothing is
 * issued and nothing is accepted.
 *
 * Each token also carries a fingerprint of the account's password hash, so changing or
 * resetting a password ends every session issued before it, and a random session id that
 * logout records as revoked.
 */
import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export const SESSION_COOKIE_NAME = "session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const MIN_SESSION_SECRET_LENGTH = 32;

/** Cookies written by earlier releases; never read, only expired. */
const RETIRED_COOKIE_NAMES = ["userId", "userEmail", "userFullName"] as const;

type SessionPayload = {
  sub: string;
  sid: string;
  pv: string;
  exp: number;
};

const readSecret = (): string | null => {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  return secret && secret.length >= MIN_SESSION_SECRET_LENGTH ? secret : null;
};

export const isSessionSecretConfigured = (): boolean => readSecret() !== null;

const hmac = (secret: string, purpose: string, value: string): string =>
  createHmac("sha256", secret).update(`${purpose}:${value}`).digest("base64url");

const safeEqual = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

export const createSessionToken = (userId: string, passwordHash: string): string => {
  const secret = readSecret();
  if (!secret) throw new Error("SESSION_SECRET_UNAVAILABLE");
  const payload: SessionPayload = {
    sub: userId,
    sid: randomBytes(16).toString("base64url"),
    pv: hmac(secret, "session-credential", passwordHash),
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(secret, "session-token", body)}`;
};

/** Returns the payload only for an authentic, unexpired token. */
export const verifySessionToken = (token: string | undefined): SessionPayload | null => {
  const secret = readSecret();
  if (!secret || !token) return null;

  const [body, signature, ...rest] = token.split(".");
  if (!body || !signature || rest.length > 0) return null;
  if (!safeEqual(signature, hmac(secret, "session-token", body))) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if ([payload.sub, payload.sid, payload.pv].some((v) => typeof v !== "string")) return null;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
};

export const sessionMatchesPasswordHash = (pv: string, passwordHash: string): boolean => {
  const secret = readSecret();
  return secret !== null && safeEqual(pv, hmac(secret, "session-credential", passwordHash));
};

const baseCookieOptions = () => ({
  path: "/" as const,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
});

type CookieWriter = {
  set: (name: string, value: string, options: Record<string, unknown>) => unknown;
};

const expireRetiredCookies = (cookies: CookieWriter) => {
  for (const name of RETIRED_COOKIE_NAMES) {
    cookies.set(name, "", { ...baseCookieOptions(), httpOnly: true, maxAge: 0 });
  }
};

/** Issue a session on a response (login, or password change by the signed-in user). */
export const writeSessionCookie = (cookies: CookieWriter, userId: string, passwordHash: string) => {
  cookies.set(SESSION_COOKIE_NAME, createSessionToken(userId, passwordHash), {
    ...baseCookieOptions(),
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  expireRetiredCookies(cookies);
};

export const clearSessionCookies = (cookies: CookieWriter) => {
  cookies.set(SESSION_COOKIE_NAME, "", { ...baseCookieOptions(), httpOnly: true, maxAge: 0 });
  expireRetiredCookies(cookies);
};
