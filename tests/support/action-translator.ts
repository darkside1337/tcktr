import { createTestTranslator } from "./i18n";

export async function getActionTranslator() {
  return createTestTranslator("en-GB");
}
