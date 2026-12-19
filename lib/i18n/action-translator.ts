import "server-only";

import { getTranslations } from "next-intl/server";

export async function getActionTranslator() {
  return getTranslations();
}
