import { createTranslator } from "use-intl";
import enMessages from "../../messages/en.json";

type TestLocale = "en-GB" | "ar-u-ca-gregory-nu-latn";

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
