import { describe, expect, it } from "vitest";
import fs from "node:fs";

import {
  APP_TO_INTL_LOCALE,
  DEFAULT_APP_LOCALE,
  LOCALE_COOKIE_NAME,
  directionForLocale,
  htmlLangForLocale,
  parseAcceptLanguage,
  resolveAppLocale,
} from "@/i18n/config";
import {
  appLocaleFromIntlLocale,
  appLocaleFromIntlLocaleStrict,
  directionForIntlLocale,
  isRtlLocale,
} from "@/lib/i18n/locale";

describe("locale config", () => {
  it("maps app locales to the expected Intl tags", () => {
    expect(APP_TO_INTL_LOCALE.en).toBe("en-GB");
    expect(APP_TO_INTL_LOCALE.ar).toBe("ar-u-ca-gregory-nu-latn");
    expect(APP_TO_INTL_LOCALE["pseudo-rtl"]).toBe("en-GB");
  });

  it("maps app locales to HTML lang attributes", () => {
    expect(htmlLangForLocale("en")).toBe("en-GB");
    expect(htmlLangForLocale("ar")).toBe("ar");
    expect(htmlLangForLocale("pseudo-rtl")).toBe("en-GB");
  });

  it("exposes the locale cookie name", () => {
    expect(LOCALE_COOKIE_NAME).toBe("tcktr_locale");
  });

  it("resolves direction from app locale", () => {
    expect(directionForLocale("en")).toBe("ltr");
    expect(directionForLocale("ar")).toBe("rtl");
    expect(directionForLocale("pseudo-rtl")).toBe("rtl");
  });

  it("maps Intl locale back to app locale without comparing Intl tags in app code", () => {
    expect(appLocaleFromIntlLocale("en-GB")).toBe("en");
    expect(appLocaleFromIntlLocale("ar-u-ca-gregory-nu-latn")).toBe("ar");
    expect(appLocaleFromIntlLocaleStrict("en-GB")).toBe("en");
    expect(appLocaleFromIntlLocaleStrict("ar-u-ca-gregory-nu-latn")).toBe("ar");
    expect(directionForIntlLocale("ar-u-ca-gregory-nu-latn")).toBe("rtl");
    expect(directionForIntlLocale("en-GB")).toBe("ltr");
  });

  it("reports RTL locales through isRtlLocale", () => {
    expect(isRtlLocale("ar-u-ca-gregory-nu-latn")).toBe(true);
    expect(isRtlLocale("ar")).toBe(true);
    expect(isRtlLocale("en-GB")).toBe(false);
    expect(isRtlLocale("fr")).toBe(false);
  });
});

describe("parseAcceptLanguage", () => {
  it("accepts English tags", () => {
    expect(parseAcceptLanguage("en")).toBe("en");
    expect(parseAcceptLanguage("en-US,en;q=0.9")).toBe("en");
    expect(parseAcceptLanguage("en-GB")).toBe("en");
  });

  it("accepts Arabic tags", () => {
    expect(parseAcceptLanguage("ar")).toBe("ar");
    expect(parseAcceptLanguage("ar-MA,ar;q=0.9")).toBe("ar");
  });

  it("fails closed for mixed, unsupported, malformed, or missing values", () => {
    expect(parseAcceptLanguage("fr")).toBeNull();
    expect(parseAcceptLanguage("fr,en;q=0.8")).toBeNull();
    expect(parseAcceptLanguage("ar,en;q=0.8")).toBeNull();
    expect(parseAcceptLanguage("en,ar;q=0.8")).toBeNull();
    expect(parseAcceptLanguage("not a locale")).toBeNull();
    expect(parseAcceptLanguage("*")).toBeNull();
    expect(parseAcceptLanguage("")).toBeNull();
    expect(parseAcceptLanguage(null)).toBeNull();
    expect(parseAcceptLanguage(undefined)).toBeNull();
  });
});

describe("resolveAppLocale", () => {
  it("defaults to English when no cookie or header is present", () => {
    expect(
      resolveAppLocale({
        cookieLocale: null,
        acceptLanguage: null,
        arabicEnabled: false,
        pseudoRtlEnabled: false,
      }),
    ).toBe(DEFAULT_APP_LOCALE);
  });

  it("uses a valid cookie before Accept-Language", () => {
    expect(
      resolveAppLocale({
        cookieLocale: "en",
        acceptLanguage: "ar",
        arabicEnabled: true,
        pseudoRtlEnabled: false,
      }),
    ).toBe("en");
  });

  it("falls back to English for invalid cookie values", () => {
    expect(
      resolveAppLocale({
        cookieLocale: "fr",
        acceptLanguage: "ar",
        arabicEnabled: true,
        pseudoRtlEnabled: false,
      }),
    ).toBe("en");
    expect(
      resolveAppLocale({
        cookieLocale: "ar-u-ca-gregory-nu-latn",
        acceptLanguage: "ar",
        arabicEnabled: true,
        pseudoRtlEnabled: false,
      }),
    ).toBe("en");
  });

  it("resolves Arabic from cookie only when the flag is on", () => {
    expect(
      resolveAppLocale({
        cookieLocale: "ar",
        acceptLanguage: "en",
        arabicEnabled: true,
        pseudoRtlEnabled: false,
      }),
    ).toBe("ar");
    expect(
      resolveAppLocale({
        cookieLocale: "ar",
        acceptLanguage: "en",
        arabicEnabled: false,
        pseudoRtlEnabled: false,
      }),
    ).toBe("en");
  });

  it("resolves Arabic from Accept-Language only when the flag is on", () => {
    expect(
      resolveAppLocale({
        cookieLocale: null,
        acceptLanguage: "ar-MA,ar;q=0.9",
        arabicEnabled: true,
        pseudoRtlEnabled: false,
      }),
    ).toBe("ar");
    expect(
      resolveAppLocale({
        cookieLocale: null,
        acceptLanguage: "ar-MA,ar;q=0.9",
        arabicEnabled: false,
        pseudoRtlEnabled: false,
      }),
    ).toBe("en");
  });

  it("accepts pseudo-rtl only when pseudo-rtl is enabled", () => {
    expect(
      resolveAppLocale({
        cookieLocale: "pseudo-rtl",
        acceptLanguage: "en",
        arabicEnabled: false,
        pseudoRtlEnabled: true,
      }),
    ).toBe("pseudo-rtl");
    expect(
      resolveAppLocale({
        cookieLocale: "pseudo-rtl",
        acceptLanguage: "en",
        arabicEnabled: false,
        pseudoRtlEnabled: false,
      }),
    ).toBe("en");
  });
});

describe("config env split", () => {
  it("keeps i18n/config.ts flag-free", () => {
    const source = fs.readFileSync("i18n/config.ts", "utf8");
    expect(source).not.toContain("process.env");
    expect(source).not.toContain("server-only");
  });

  it("keeps the Arabic flag in server-config only", () => {
    const source = fs.readFileSync("i18n/server-config.ts", "utf8");
    expect(source).toContain('import "server-only"');
    expect(source).toContain("I18N_ARABIC_ENABLED");
    expect(source).not.toContain("NEXT_PUBLIC_I18N");
  });
});
