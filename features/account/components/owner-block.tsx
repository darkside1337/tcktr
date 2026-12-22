import { useLocale, useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { isolateAuto } from "@/lib/i18n/bidi";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { formatList } from "@/lib/i18n/format";
import { directionForIntlLocale } from "@/lib/i18n/locale";

export function ownerDeletionSentence(
  organizationNames: readonly string[],
  t: MessageTranslator,
  locale: string,
): string {
  if (organizationNames.length === 0) {
    return "";
  }
  const rtl = directionForIntlLocale(locale) === "rtl";
  const names = formatList(
    rtl ? organizationNames.map(isolateAuto) : [...organizationNames],
    locale,
  );
  return t("Account.ownerBlock.sentence", { names });
}

export function AccountDeletionOwnerBlock({
  organizationNames,
}: {
  organizationNames: readonly string[];
}) {
  const t = useTranslations();
  const locale = useLocale();

  if (organizationNames.length === 0) {
    return null;
  }

  return (
    <InlineNotice tone="warning" title={t("Account.ownerBlock.title")}>
      {ownerDeletionSentence(organizationNames, t, locale)}
    </InlineNotice>
  );
}
