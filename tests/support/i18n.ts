import { createTranslator } from "use-intl";
import enMessages from "@/messages/en.json";

type TestLocale = "en-GB" | "ar-u-ca-gregory-nu-latn";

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

export function createTestTranslator(locale: TestLocale = "en-GB") {
  return createTranslator({
    locale,
    messages: enMessages as typeof enMessages,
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
