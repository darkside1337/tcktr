import type { ReactNode } from "react";
import enMessages from "@/messages/en.json" with { type: "json" };
import { scopedTranslator } from "./use-intl-translator";

// Unit tests render views with `renderToStaticMarkup`, outside a Next request
// and outside any provider. next-intl's hook needs a provider, so the unit
// project aliases the `next-intl` entry to this English translator over the
// real catalog. Assertions keep checking the real English copy, and the
// Playwright suite still exercises the real provider wiring.

export function useTranslations(namespace?: string) {
  return scopedTranslator(namespace);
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
