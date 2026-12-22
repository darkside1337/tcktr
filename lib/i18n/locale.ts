import {
  APP_TO_INTL_LOCALE,
  DEFAULT_APP_LOCALE,
  type AppLocale,
  type AppLocaleOrPseudo,
  directionForLocale,
  isAppLocale,
  isPseudoLocale,
} from "@/i18n/config";

const INTL_TO_APP_LOCALE = Object.entries(APP_TO_INTL_LOCALE).reduce<
  Record<string, AppLocaleOrPseudo>
>((map, [appLocale, intlLocale]) => {
  // Prefer the primary app locale (en) over pseudo-rtl when tags collide.
  if (!(intlLocale in map) || appLocale !== "pseudo-rtl") {
    map[intlLocale] = appLocale as AppLocaleOrPseudo;
  }
  return map;
}, {});

export function appLocaleFromIntlLocale(locale: string): AppLocaleOrPseudo {
  const mapped = INTL_TO_APP_LOCALE[locale];
  if (mapped) return mapped;
  // Fall back to the English app locale for unknown tags.
  if (isAppLocale(locale) || isPseudoLocale(locale)) return locale;
  return DEFAULT_APP_LOCALE;
}

export function directionForIntlLocale(locale: string): "ltr" | "rtl" {
  return directionForLocale(appLocaleFromIntlLocale(locale));
}

export function isRtlLocale(locale: string): boolean {
  return directionForIntlLocale(locale) === "rtl";
}

export function appLocaleFromIntlLocaleStrict(locale: string): AppLocale {
  const appLocale = appLocaleFromIntlLocale(locale);
  return appLocale === "pseudo-rtl" ? "en" : appLocale;
}
