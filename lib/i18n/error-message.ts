import { isCodedError, type ErrorParams } from "@/lib/observability/errors";
import type { MessageKey } from "@/lib/i18n/message-key";

// Structural subset of next-intl's translator that both getActionTranslator()
// and tests/support/i18n's createTranslator satisfy.
export type MessageValues = Record<string, string | number | Date>;

export type MessageTranslator = (
  key: MessageKey,
  values?: MessageValues,
) => string;

export function resolveMessage<Code extends string>(
  t: MessageTranslator,
  keys: Record<Code, MessageKey>,
  code: Code,
  params?: ErrorParams,
): string {
  return t(keys[code], params);
}

// Resolves a thrown error's stable code through a feature map without ever
// reading error.message, so no English diagnostic can leak into user copy.
export function errorCodeOrFallback<Code extends string>(
  error: unknown,
  keys: Record<Code, MessageKey>,
  fallback: Code,
): Code {
  if (!isCodedError(error)) {
    return fallback;
  }
  if (Object.hasOwn(keys, error.code)) {
    return error.code as Code;
  }
  return fallback;
}
