import "server-only";

import { getLocale, getTranslations } from "next-intl/server";
import { cookies, headers } from "next/headers";
import {
  DEFAULT_APP_LOCALE,
  LOCALE_COOKIE_NAME,
  type AppLocale,
  resolveAppLocale,
} from "@/i18n/config";
import { isArabicEnabled, isPseudoRtlEnabled } from "@/i18n/server-config";
import { appLocaleFromIntlLocaleStrict } from "./locale";

export async function getAppLocale(): Promise<AppLocale> {
  // Prefer the real request resolution so pseudo-rtl is detected even though it
  // shares an Intl tag with English. Falls back to reverse-mapping the Intl tag.
  try {
    const cookieStore = await cookies();
    const headerStore = await headers();
    const resolved = resolveAppLocale({
      cookieLocale: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
      acceptLanguage: headerStore.get("accept-language"),
      arabicEnabled: isArabicEnabled(),
      pseudoRtlEnabled: isPseudoRtlEnabled(),
    });
    return resolved === "pseudo-rtl" ? "en" : resolved;
  } catch {
    const intlLocale = await getLocale();
    return appLocaleFromIntlLocaleStrict(intlLocale);
  }
}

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

export async function getDirection(): Promise<"ltr" | "rtl"> {
  const locale = await getResolvedAppLocale();
  return locale === "ar" || locale === "pseudo-rtl" ? "rtl" : "ltr";
}

export async function getActionTranslator() {
  return getTranslations();
}
