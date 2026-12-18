/** Error code returned (HTTP 403) by the review APIs to supervisors that still hold a temporary password. */
export const PASSWORD_CHANGE_REQUIRED_CODE = "password_change_required";

export const isPasswordChangeRequired = (status: number, body: unknown): boolean =>
  status === 403 &&
  typeof body === "object" &&
  body !== null &&
  (body as { error?: unknown }).error === PASSWORD_CHANGE_REQUIRED_CODE;

export const PASSWORD_CHANGE_REQUIRED_MESSAGE = {
  ar: "يجب تغيير كلمة المرور الأولية قبل المتابعة",
  en: "You must change your initial password before continuing",
} as const;
