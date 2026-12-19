import "server-only";

import { cookies, headers } from "next/headers";
import {
  LOCALE_COOKIE_NAME,
  type AppLocale,
  resolveAppLocale,
} from "@/i18n/config";
import { isArabicEnabled, isPseudoRtlEnabled } from "@/i18n/server-config";

export async function getResolvedAppLocale() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  return resolveAppLocale({
    cookieLocale: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    acceptLanguage: headerStore.get("accept-language"),
    arabicEnabled: isArabicEnabled(),
    pseudoRtlEnabled: isPseudoRtlEnabled(),
  });
}

export async function getAppLocale(): Promise<AppLocale> {
  const resolved = await getResolvedAppLocale();
  return resolved === "pseudo-rtl" ? "en" : resolved;
}

export async function getDirection(): Promise<"ltr" | "rtl"> {
  const locale = await getResolvedAppLocale();
  return locale === "ar" || locale === "pseudo-rtl" ? "rtl" : "ltr";
}
