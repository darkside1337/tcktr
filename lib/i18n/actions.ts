"use server";

import { cookies } from "next/headers";
import {
  isAppLocale,
  LOCALE_COOKIE_NAME,
  localeCookieOptions,
} from "@/i18n/config";
import { isArabicEnabled } from "@/i18n/server-config";

export type SetLocaleResult = { ok: true } | { ok: false };

// The switcher reloads the current URL itself, so the action only persists the
// choice: no redirect, and no untrusted destination is read or forwarded.
export async function setLocaleAction(
  locale: string,
): Promise<SetLocaleResult> {
  if (!isAppLocale(locale)) {
    return { ok: false };
  }
  if (locale === "ar" && !isArabicEnabled()) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(
    LOCALE_COOKIE_NAME,
    locale,
    localeCookieOptions(process.env.NODE_ENV === "production"),
  );
  return { ok: true };
}
