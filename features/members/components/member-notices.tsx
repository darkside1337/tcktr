import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { buttonVariants } from "@/components/ui/button";

export type MemberNotice =
  { kind: "success"; title: string; body: string } | { kind: "conflict" };

export function MemberNoticesView({
  notice,
  reloadHref,
}: {
  notice: MemberNotice | null;
  reloadHref: string;
}) {
  const t = useTranslations("Members");
  if (!notice) return null;

  if (notice.kind === "success") {
    return (
      <InlineNotice tone="success" title={notice.title}>
        {notice.body}
      </InlineNotice>
    );
  }

  return (
    <InlineNotice
      tone="warning"
      panel
      title={t("Errors.memberChangedConflictTitle")}
      action={
        <a href={reloadHref} className={buttonVariants()}>
          {t("conflictAction")}
        </a>
      }
    >
      {t("Errors.memberChangedConflictBody")}
    </InlineNotice>
  );
}
