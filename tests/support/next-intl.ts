import type { ReactNode } from "react";
import { createTranslator } from "use-intl";
import enMessages from "@/messages/en.json";

// Unit tests render views with `renderToStaticMarkup`, outside a Next request
// and outside any provider. next-intl's hook needs a provider, so the unit
// project aliases the `next-intl` entry to this English translator over the
// real catalog. Assertions keep checking the real English copy, and the
// Playwright suite still exercises the real provider wiring.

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

export function useTranslations(namespace?: string): Translator {
  return scoped(namespace);
}

export function useLocale(): string {
  return "en-GB";
}

export function useMessages(): typeof enMessages {
  return enMessages;
}

export function NextIntlClientProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return children;
}
