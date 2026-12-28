import { createTranslator } from "use-intl";
import enMessages from "@/messages/en.json" with { type: "json" };

// Shared by the next-intl test doubles: one English translator over the real
// catalog, scoped to a namespace the way the hooks are.
type Translator = ReturnType<typeof createTranslator>;

const translator = createTranslator({
  locale: "en-GB",
  messages: enMessages,
});

export function scopedTranslator(namespace?: string): Translator {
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
