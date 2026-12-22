import type { APIRequestContext, Page } from "@playwright/test";
import { expectNoBlockingAxe } from "./axe";
import { expectNoEnglishLeak, type EnglishLeakOptions } from "./english-leak";
import { ARABIC_LOCALE } from "./i18n";
import { expectNoHorizontalOverflow, setLocale } from "./rtl";
import type { E2eUser, Run } from "./run";

// The three checks every Arabic screen must pass, in this order: the copy is
// Arabic-only, the layout fits the viewport, then the accessibility scan runs
// on the settled page. Callers pass only the review allowances the leak scan
// needs; everything else stays the scan's default.
export async function expectArabicScreen(
  page: Page,
  width: number,
  leak: EnglishLeakOptions = {},
) {
  await expectNoEnglishLeak(page, leak);
  await expectNoHorizontalOverflow(page, width);
  await expectNoBlockingAxe(page);
}

// Sign-in replaces the context cookies, so the locale must be set after it.
export async function signInAsArabic(
  run: Run,
  page: Page,
  request: APIRequestContext,
  baseURL: string | undefined,
  user: E2eUser,
) {
  await run.signIn(request, page.context(), user);
  await setLocale(page.context(), baseURL, ARABIC_LOCALE);
}
