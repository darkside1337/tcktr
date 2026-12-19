import type enMessages from "../messages/en.json";
import type { formats } from "./formats";
import type { APP_TO_INTL_LOCALE } from "./config";

type IntlLocale = (typeof APP_TO_INTL_LOCALE)[keyof typeof APP_TO_INTL_LOCALE];

declare module "next-intl" {
  interface AppConfig {
    Locale: IntlLocale;
    Messages: typeof enMessages;
    Formats: typeof formats;
  }
}
