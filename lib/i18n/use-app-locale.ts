"use client";

import { useLocale } from "next-intl";
import { appLocaleFromIntlLocaleStrict } from "./locale";
import type { AppLocale } from "@/i18n/config";

export function useAppLocale(): AppLocale {
  return appLocaleFromIntlLocaleStrict(useLocale());
}
