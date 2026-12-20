import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import enMessages from "@/messages/en.json";
import {
  DEFAULT_APP_LOCALE,
  LOCALE_COOKIE_NAME,
  PSEUDO_RTL_LOCALE,
  type AppLocaleOrPseudo,
  intlLocaleForAppLocale,
  isAppLocale,
  isPseudoLocale,
  resolveAppLocale,
} from "./config";
import { formats } from "./formats";
import { createPseudoMessages } from "./pseudo";
import { isArabicEnabled, isPseudoRtlEnabled } from "./server-config";

export { formats };

async function loadMessages(locale: AppLocaleOrPseudo) {
  if (locale === "en") return enMessages;

  // Phase 0 ships only English. For ar outside production, use an explicit
  // temporary English fallback. Production fails closed to English.
  if (process.env.NODE_ENV === "production") {
    return enMessages;
  }

  if (locale === PSEUDO_RTL_LOCALE) {
    return createPseudoMessages(enMessages);
  }

  if (locale === "ar") {
    return enMessages;
  }

  return enMessages;
}

function resolveRequestLocale(input: {
  cookieLocale?: string | null;
  acceptLanguage?: string | null;
}): AppLocaleOrPseudo {
  const locale = resolveAppLocale({
    cookieLocale: input.cookieLocale,
    acceptLanguage: input.acceptLanguage,
    arabicEnabled: isArabicEnabled(),
    pseudoRtlEnabled: isPseudoRtlEnabled(),
  });

  // Defense in depth: pseudo-rtl is never accepted in production.
  if (isPseudoLocale(locale) && process.env.NODE_ENV === "production") {
    return DEFAULT_APP_LOCALE;
  }

  if (isAppLocale(locale) || (isPseudoLocale(locale) && isPseudoRtlEnabled())) {
    if (locale === "ar" && !isArabicEnabled()) return DEFAULT_APP_LOCALE;
    return locale;
  }

  return DEFAULT_APP_LOCALE;
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  const acceptLanguage = headerStore.get("accept-language");

  const appLocale = resolveRequestLocale({ cookieLocale, acceptLanguage });
  const messages = await loadMessages(appLocale);

  return {
    locale: intlLocaleForAppLocale(appLocale),
    messages,
    formats,
    getMessageFallback({ namespace, key }) {
      return namespace ? `${namespace}.${key}` : key;
    },
    onError(error) {
      if (process.env.NODE_ENV === "production") return;
      console.error(error);
    },
  };
});
