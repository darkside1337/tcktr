import { useTranslations } from "next-intl";

// The P-12 create head: the screen title and its lead. Attachment limits and
// types belong to the attachment control in the form, not to this head.
export function RequestHead() {
  const t = useTranslations("Tickets.create");

  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
        {t("title")}
      </h1>
      <p className="text-[13px] leading-5 text-muted-foreground">{t("lead")}</p>
    </header>
  );
}
