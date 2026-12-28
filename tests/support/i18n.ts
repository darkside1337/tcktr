import { createTranslator } from "use-intl";
import { createPseudoMessages } from "@/i18n/pseudo";
import arMessages from "@/messages/ar.json" with { type: "json" };
import enMessages from "@/messages/en.json" with { type: "json" };

type TestLocale = "en-GB" | "ar-u-ca-gregory-nu-latn" | "pseudo-rtl";

// The app locale cookie value (not the Intl tag) the Arabic e2e tests set.
export const ARABIC_LOCALE = "ar";

const MESSAGES: Record<TestLocale, unknown> = {
  "en-GB": enMessages,
  "ar-u-ca-gregory-nu-latn": arMessages,
  // Mirrors i18n/request.ts: pseudo-rtl is pseudo-expanded English.
  "pseudo-rtl": createPseudoMessages(enMessages),
};

// pseudo-rtl is an app locale, not an Intl one: the request config formats it
// as en-GB while the document direction stays RTL.
const INTL_LOCALE = {
  "en-GB": "en-GB",
  "ar-u-ca-gregory-nu-latn": "ar-u-ca-gregory-nu-latn",
  "pseudo-rtl": "en-GB",
} as const satisfies Record<TestLocale, string>;

export type JsonValue =
  string | number | boolean | null | { [key: string]: JsonValue } | JsonValue[];

export function collectStrings(
  value: JsonValue,
  prefix = "",
): Array<{ key: string; value: string }> {
  if (typeof value === "string") {
    return [{ key: prefix, value }];
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    collectStrings(child, prefix ? `${prefix}.${key}` : key),
  );
}

// Arabic e2e resolves every expected string through this helper, so the tests
// never embed Arabic prose and a catalog edit cannot silently drift from them.
export function createTestTranslator(locale: TestLocale = "en-GB") {
  return createTranslator({
    locale: INTL_LOCALE[locale],
    messages: MESSAGES[locale] as typeof enMessages,
    onError(error: unknown) {
      throw error instanceof Error ? error : new Error(String(error));
    },
    getMessageFallback({
      namespace,
      key,
    }: {
      namespace?: string;
      key: string;
    }) {
      const path = namespace ? `${namespace}.${key}` : key;
      throw new Error(`Missing test message: ${path}`);
    },
  });
}
