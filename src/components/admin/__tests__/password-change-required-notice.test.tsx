import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PasswordChangeRequiredNotice from "@/components/admin/PasswordChangeRequiredNotice";

describe("PasswordChangeRequiredNotice", () => {
  it("shows the Arabic message and a link to /settings", () => {
    const html = renderToStaticMarkup(<PasswordChangeRequiredNotice isAr />);
    expect(html).toContain("يجب تغيير كلمة المرور الأولية قبل المتابعة");
    expect(html).toContain('href="/settings"');
    expect(html).toContain('role="alert"');
  });
  it("shows the English message", () => {
    const html = renderToStaticMarkup(<PasswordChangeRequiredNotice isAr={false} />);
    expect(html).toContain("change your initial password");
    expect(html).toContain("Go to settings");
  });
});
