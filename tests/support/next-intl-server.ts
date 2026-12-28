import enMessages from "@/messages/en.json" with { type: "json" };
import { scopedTranslator } from "./use-intl-translator";

// Server-side counterpart of ./next-intl for the unit project. Async Server
// Components that call getTranslations still resolve real English copy when a
// test imports them outside a Next request.

export async function getTranslations(namespace?: string) {
  return scopedTranslator(namespace);
}

export async function getMessages(): Promise<typeof enMessages> {
  return enMessages;
}

export async function getLocale(): Promise<string> {
  return "en-GB";
}

// i18n/request.ts calls this at module load to build its default export.
export function getRequestConfig<T>(callback: T): T {
  return callback;
}
