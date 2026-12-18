import { describe, expect, it } from "vitest";
import {
  newPasswordMeetsPolicyForRole,
  roleRequiresStrongPassword,
  validateStrongPassword,
} from "@/lib/strong-password-policy";
import { validateInitialPassword } from "@/lib/domain-reviewer-seed";
import { DOMAIN_REVIEWER_ROLES } from "@/lib/achievement-review-domains";
import {
  isPasswordChangeRequired,
  PASSWORD_CHANGE_REQUIRED_MESSAGE,
} from "@/lib/password-change-required";

describe("strong password policy", () => {
  it("is the same rule as the seed validator (single source)", () => {
    expect(validateInitialPassword).toBe(validateStrongPassword);
    expect(validateStrongPassword("short")).toEqual({ ok: false, reason: "must be at least 12 characters" });
    expect(validateStrongPassword("Abcdefgh1234").ok).toBe(false); // no symbol
    expect(validateStrongPassword("Abcdefg h1234!").ok).toBe(false); // whitespace
    expect(validateStrongPassword("Abcdefgh123!").ok).toBe(true);
  });

  it("applies only to the five supervisor roles", () => {
    for (const r of DOMAIN_REVIEWER_ROLES) {
      expect(roleRequiresStrongPassword(r)).toBe(true);
      expect(newPasswordMeetsPolicyForRole(r, "Short1abc")).toBe(false);
    }
    for (const r of ["admin", "supervisor", "schoolAdmin", "teacher", "judge", "student", undefined]) {
      expect(roleRequiresStrongPassword(r)).toBe(false);
      expect(newPasswordMeetsPolicyForRole(r, "Short1abc")).toBe(true);
    }
  });

  it("never echoes the value in a reason", () => {
    const v = "Secretvalue1";
    const r = validateStrongPassword(v);
    expect(JSON.stringify(r)).not.toContain(v);
  });
});

describe("password_change_required handling", () => {
  it("recognises only the 403 password_change_required body", () => {
    expect(isPasswordChangeRequired(403, { error: "password_change_required" })).toBe(true);
    expect(isPasswordChangeRequired(403, { error: "Forbidden" })).toBe(false);
    expect(isPasswordChangeRequired(401, { error: "password_change_required" })).toBe(false);
    expect(isPasswordChangeRequired(403, null)).toBe(false);
  });

  it("has the Arabic and English messages", () => {
    expect(PASSWORD_CHANGE_REQUIRED_MESSAGE.ar).toBe("يجب تغيير كلمة المرور الأولية قبل المتابعة");
    expect(PASSWORD_CHANGE_REQUIRED_MESSAGE.en).toContain("change your initial password");
  });
});
