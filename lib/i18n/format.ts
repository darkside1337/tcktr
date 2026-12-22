import { APP_TO_INTL_LOCALE } from "@/i18n/config";

type IntlLocaleTag =
  (typeof APP_TO_INTL_LOCALE)[keyof typeof APP_TO_INTL_LOCALE];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const listFormatters = new Map<string, Intl.ListFormat>();
const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();
const numberFormatters = new Map<string, Intl.NumberFormat>();

function dtKey(locale: string, options: Intl.DateTimeFormatOptions): string {
  return `${locale}::${JSON.stringify(options)}`;
}

function getDateTimeFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = dtKey(locale, options);
  let formatter = dateTimeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateTimeFormatters.set(key, formatter);
  }
  return formatter;
}

function getListFormatter(
  locale: string,
  options: Intl.ListFormatOptions,
): Intl.ListFormat {
  const key = `${locale}::${JSON.stringify(options)}`;
  let formatter = listFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.ListFormat(locale, options);
    listFormatters.set(key, formatter);
  }
  return formatter;
}

function getRelativeFormatter(
  locale: string,
  options: Intl.RelativeTimeFormatOptions,
): Intl.RelativeTimeFormat {
  const key = `${locale}::${JSON.stringify(options)}`;
  let formatter = relativeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(locale, options);
    relativeFormatters.set(key, formatter);
  }
  return formatter;
}

function getNumberFormatter(
  locale: string,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = `${locale}::${JSON.stringify(options)}`;
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormatters.set(key, formatter);
  }
  return formatter;
}

export function resolveIntlLocale(locale: string): string {
  if (locale === "en" || locale === "ar") return APP_TO_INTL_LOCALE[locale];
  return locale;
}

const UTC_SHORT_DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
};

const UTC_LONG_DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
};

const UTC_DAY_MONTH: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
};

const UTC_TIME: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
};

const LOCAL_SAVED_DAY: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
};

const LOCAL_SAVED_TIME: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
};

export function formatUtcShortDate(
  value: string | Date,
  locale: string = "en-GB",
): string {
  return getDateTimeFormatter(resolveIntlLocale(locale), UTC_SHORT_DATE).format(
    new Date(value),
  );
}

export function formatUtcLongDate(
  value: string | Date,
  locale: string = "en-GB",
): string {
  return getDateTimeFormatter(resolveIntlLocale(locale), UTC_LONG_DATE).format(
    new Date(value),
  );
}

export function formatUtcTime(
  value: string | Date,
  locale: string = "en-GB",
): string {
  return getDateTimeFormatter(resolveIntlLocale(locale), UTC_TIME).format(
    new Date(value),
  );
}

export function formatUtcDayMonth(
  value: string | Date,
  locale: string = "en-GB",
): string {
  return getDateTimeFormatter(resolveIntlLocale(locale), UTC_DAY_MONTH).format(
    new Date(value),
  );
}

export function formatCountsUpdatedAtUtc(iso: string): string {
  const date = new Date(iso);
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

export type SavedAtParts = {
  day: string;
  time: string;
};

export function formatSavedAtLocalParts(
  value: string,
  locale: string = "en-GB",
): SavedAtParts | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const tag = resolveIntlLocale(locale);
  return {
    day: getDateTimeFormatter(tag, LOCAL_SAVED_DAY).format(date),
    time: getDateTimeFormatter(tag, LOCAL_SAVED_TIME).format(date),
  };
}

export type RelativeTimeValue =
  | { kind: "just-now" }
  | { kind: "minutes" | "hours" | "days"; value: number; text: string }
  | { kind: "absolute"; text: string };

export function formatRelativeTime(
  value: string,
  now: Date = new Date(),
  locale: string = "en-GB",
): RelativeTimeValue {
  const moment = new Date(value);
  const elapsed = now.getTime() - moment.getTime();
  const tag = resolveIntlLocale(locale);
  const rtf = getRelativeFormatter(tag, { numeric: "always", style: "long" });

  if (elapsed < MINUTE) {
    return { kind: "just-now" };
  }
  if (elapsed < HOUR) {
    const value = Math.floor(elapsed / MINUTE);
    return { kind: "minutes", value, text: rtf.format(-value, "minute") };
  }
  if (elapsed < DAY) {
    const value = Math.floor(elapsed / HOUR);
    return { kind: "hours", value, text: rtf.format(-value, "hour") };
  }
  if (elapsed < MONTH) {
    const value = Math.floor(elapsed / DAY);
    return { kind: "days", value, text: rtf.format(-value, "day") };
  }

  return { kind: "absolute", text: formatUtcShortDate(moment, tag) };
}

export function formatList(items: string[], locale: string = "en-GB"): string {
  return getListFormatter(resolveIntlLocale(locale), {
    style: "long",
    type: "conjunction",
  }).format(items);
}

export function formatRelativeTimeLabel(
  value: string,
  justNow: string,
  locale: string = "en-GB",
  now: Date = new Date(),
): string {
  const relative = formatRelativeTime(value, now, locale);
  return relative.kind === "just-now" ? justNow : relative.text;
}

function trimDecimal(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "");
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${trimDecimal(bytes / 1024)} KB`;
  }
  return `${trimDecimal(bytes / (1024 * 1024))} MB`;
}

export function formatNumber(
  value: number,
  locale: string = "en-GB",
  options: Intl.NumberFormatOptions = {},
): string {
  return getNumberFormatter(resolveIntlLocale(locale), options).format(value);
}

export function formatCount(value: number, locale: string = "en-GB"): string {
  return formatNumber(value, locale, { maximumFractionDigits: 0 });
}
