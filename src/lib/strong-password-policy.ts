import { isDomainReviewerRole } from "@/lib/achievement-review-domains";
import { newPasswordMeetsPolicy } from "@/lib/user-account-preferences";

/** Strong policy: used by the supervisor seed and by password CHANGE for the five supervisor roles. */
export const MIN_STRONG_PASSWORD_LENGTH = 12;

export const evaluateStrongPassword = (pw: string) => ({
  minLength: pw.length >= MIN_STRONG_PASSWORD_LENGTH,
  lower: /[a-z]/.test(pw),
  upper: /[A-Z]/.test(pw),
  digit: /\d/.test(pw),
  symbol: /[^A-Za-z0-9]/.test(pw),
  noWhitespace: !/\s/.test(pw),
});

/** The reason NEVER contains the value itself. */
export const validateStrongPassword = (value: unknown): { ok: true } | { ok: false; reason: string } => {
  if (typeof value !== "string" || value.length === 0) return { ok: false, reason: "is not set" };
  if (value.length < MIN_STRONG_PASSWORD_LENGTH) {
    return { ok: false, reason: `must be at least ${MIN_STRONG_PASSWORD_LENGTH} characters` };
  }
  if (/\s/.test(value)) return { ok: false, reason: "must not contain whitespace" };
  const e = evaluateStrongPassword(value);
  if (!e.lower || !e.upper || !e.digit || !e.symbol) {
    return { ok: false, reason: "must contain lowercase, uppercase, a digit and a symbol" };
  }
  return { ok: true };
};

/** Supervisor roles need the strong policy; every other role keeps the existing one. */
export const roleRequiresStrongPassword = (role: unknown): boolean => isDomainReviewerRole(role);

export const newPasswordMeetsPolicyForRole = (role: unknown, pw: string): boolean =>
  roleRequiresStrongPassword(role) ? validateStrongPassword(pw).ok : newPasswordMeetsPolicy(pw);

export const STRONG_PASSWORD_ERROR_EN =
  "New password must be at least 12 characters and include a lowercase letter, an uppercase letter, a number and a symbol, with no spaces";
export const STRONG_PASSWORD_HINT_AR =
  "12 حرفًا على الأقل، مع حرف صغير وحرف كبير ورقم ورمز، دون مسافات";
export const STRONG_PASSWORD_HINT_EN =
  "At least 12 characters with a lowercase letter, an uppercase letter, a number and a symbol (no spaces)";
