import { useLocale, useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { isolateLtr } from "@/lib/i18n/bidi";
import { directionForIntlLocale } from "@/lib/i18n/locale";

export function InvitationRevokedNotice({ email }: { email: string }) {
  const t = useTranslations("Invitations.revoke");
  const rtl = directionForIntlLocale(useLocale()) === "rtl";

  return (
    <div className="flex w-full min-w-0 flex-col rounded-xl border border-border bg-card p-4 md:p-6">
      <InlineNotice tone="success" title={t("noticeTitle")}>
        {t("noticeBody", { email: rtl ? isolateLtr(email) : email })}
      </InlineNotice>
    </div>
  );
}
