import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// The composer-level notice when an attachment action finds no session: a
// sign-in link in the existing notice slot, never a dead-end file row.
export function AttachmentSessionNotice({
  signInHref,
}: {
  signInHref: string;
}): ReactNode {
  const t = useTranslations("Attachments");
  return (
    <InlineNotice tone="error" title={t("Errors.sessionExpired")}>
      <a href={signInHref} className={NOTICE_LINK}>
        {t("session.signIn")}
      </a>
    </InlineNotice>
  );
}
