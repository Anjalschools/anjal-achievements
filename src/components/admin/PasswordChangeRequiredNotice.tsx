"use client";

import Link from "next/link";
import { PASSWORD_CHANGE_REQUIRED_MESSAGE } from "@/lib/password-change-required";

type Props = { isAr: boolean };

const PasswordChangeRequiredNotice = ({ isAr }: Props) => (
  <div
    className="mx-auto my-12 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center"
    role="alert"
    dir={isAr ? "rtl" : "ltr"}
  >
    <p className="text-base font-semibold text-amber-950">
      {isAr ? PASSWORD_CHANGE_REQUIRED_MESSAGE.ar : PASSWORD_CHANGE_REQUIRED_MESSAGE.en}
    </p>
    <Link
      href="/settings"
      className="mt-4 inline-block rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
    >
      {isAr ? "الذهاب إلى الإعدادات" : "Go to settings"}
    </Link>
  </div>
);

export default PasswordChangeRequiredNotice;
