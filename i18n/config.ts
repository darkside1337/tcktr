export const APP_LOCALES = ["en", "ar"] as const;

export type AppLocale = (typeof APP_LOCALES)[number];

export const PSEUDO_RTL_LOCALE = "pseudo-rtl" as const;

export type AppLocaleOrPseudo = AppLocale | typeof PSEUDO_RTL_LOCALE;

export const DEFAULT_APP_LOCALE: AppLocale = "en";

export const LOCALE_COOKIE_NAME = "tcktr_locale";
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export const LOCALE_COOKIE_ATTRIBUTES = {
  name: LOCALE_COOKIE_NAME,
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS,
} as const;

export type LocaleCookieOptions = {
  path: string;
  sameSite: "lax";
  httpOnly: true;
  maxAge: number;
  secure: boolean;
};

// Secure is the caller's decision (the server action reads NODE_ENV); this
// module stays environment- and runtime-import-free.
export function localeCookieOptions(secure: boolean): LocaleCookieOptions {
  return {
    path: LOCALE_COOKIE_ATTRIBUTES.path,
    sameSite: LOCALE_COOKIE_ATTRIBUTES.sameSite,
    httpOnly: LOCALE_COOKIE_ATTRIBUTES.httpOnly,
    maxAge: LOCALE_COOKIE_ATTRIBUTES.maxAge,
    secure,
  };
}

export type LocaleOption = {
  locale: AppLocale;
  label: string;
  lang: AppLocale;
};

// Endonyms: each option's label is written in its own language, so the label
// element carries a matching lang attribute.
export const LOCALE_OPTIONS = [
  { locale: "en", label: "English", lang: "en" },
  { locale: "ar", label: "العربية", lang: "ar" },
] as const satisfies readonly LocaleOption[];

export const APP_TO_INTL_LOCALE = {
  en: "en-GB",
  ar: "ar-u-ca-gregory-nu-latn",
  [PSEUDO_RTL_LOCALE]: "en-GB",
} as const satisfies Record<AppLocaleOrPseudo, string>;

export type IntlLocale = (typeof APP_TO_INTL_LOCALE)[AppLocaleOrPseudo];

const APP_LOCALE_SET = new Set<string>(APP_LOCALES);

export function isAppLocale(value: string): value is AppLocale {
  return APP_LOCALE_SET.has(value);
}

export function isPseudoLocale(
  value: string,
): value is typeof PSEUDO_RTL_LOCALE {
  return value === PSEUDO_RTL_LOCALE;
}

export function directionForLocale(locale: AppLocaleOrPseudo): "ltr" | "rtl" {
  return locale === "ar" || locale === PSEUDO_RTL_LOCALE ? "rtl" : "ltr";
}

export function intlLocaleForAppLocale(locale: AppLocaleOrPseudo): IntlLocale {
  return APP_TO_INTL_LOCALE[locale];
}

export function htmlLangForLocale(locale: AppLocaleOrPseudo): string {
  if (locale === "ar") return "ar";
  return APP_TO_INTL_LOCALE.en;
}

function parseAcceptLanguageEntry(entry: string): AppLocale | "other" | null {
  const [token] = entry.trim().split(";");
  if (!token) return null;
  const tag = token.trim();
  if (!tag) return null;
  if (tag === "*") return "other";
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(tag)) return null;
  const lower = tag.toLowerCase();
  if (lower === "en" || lower.startsWith("en-")) return "en";
  if (lower === "ar" || lower.startsWith("ar-")) return "ar";
  return "other";
}

export function parseAcceptLanguage(
  value: string | null | undefined,
): AppLocale | null {
  if (!value) return null;
  const seen = new Set<AppLocale | "other">();
  let hasAny = false;
  for (const part of value.split(",")) {
    if (!part.trim()) continue;
    hasAny = true;
    const parsed = parseAcceptLanguageEntry(part);
    if (parsed === null) return null;
    seen.add(parsed);
  }
  if (!hasAny) return null;
  // Mixed or unsupported languages fail closed to English.
  if (seen.size !== 1) return null;
  const [only] = [...seen];
  if (only === "en" || only === "ar") return only;
  return null;
}

export type ResolveAppLocaleInput = {
  cookieLocale?: string | null;
  acceptLanguage?: string | null;
  arabicEnabled: boolean;
  pseudoRtlEnabled: boolean;
};

export function resolveAppLocale(
  input: ResolveAppLocaleInput,
): AppLocaleOrPseudo {
  const cookie = input.cookieLocale?.trim();
  if (cookie) {
    if (isPseudoLocale(cookie)) {
      return input.pseudoRtlEnabled ? PSEUDO_RTL_LOCALE : DEFAULT_APP_LOCALE;
    }
    if (isAppLocale(cookie)) {
      if (cookie === "ar") {
        return input.arabicEnabled ? "ar" : DEFAULT_APP_LOCALE;
      }
      return cookie;
    }
    return DEFAULT_APP_LOCALE;
  }

  const fromHeader = parseAcceptLanguage(input.acceptLanguage);
  if (fromHeader === "ar") {
    return input.arabicEnabled ? "ar" : DEFAULT_APP_LOCALE;
  }
  if (fromHeader === "en") return "en";
  return DEFAULT_APP_LOCALE;
}
