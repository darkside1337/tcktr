import { createTranslator } from "use-intl";
import enMessages from "@/messages/en.json";

// Server-side counterpart of ./next-intl for the unit project. Async Server
// Components that call getTranslations still resolve real English copy when a
// test imports them outside a Next request.

type Translator = ReturnType<typeof createTranslator>;

const translator = createTranslator({
  locale: "en-GB",
  messages: enMessages,
});

function scoped(namespace?: string): Translator {
  const t = ((key: string, values?: Record<string, unknown>) =>
    translator(
      (namespace ? `${namespace}.${key}` : key) as never,
      values as never,
    )) as Translator;
  t.rich = ((key: string, values?: Record<string, unknown>) =>
    translator.rich(
      (namespace ? `${namespace}.${key}` : key) as never,
      values as never,
    )) as Translator["rich"];
  return t;
}

export async function getTranslations(namespace?: string): Promise<Translator> {
  return scoped(namespace);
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
