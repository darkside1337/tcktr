import { TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { isolateAuto } from "@/lib/i18n/bidi";
import { directionForIntlLocale } from "@/lib/i18n/locale";

// The resolved-state warning pinned directly above the composer: a
// surface-container band with the warning glyph carrying the single sentence
// that a reply reopens the request. `organizationName` defaults to the
// framed "Northwind" so existing callers keep compiling; the page passes the
// organisation's real name when it wires this wave.
export function ResolvedWarning({
  organizationName: rawOrganizationName = "Northwind",
}: {
  organizationName?: string;
}) {
  const t = useTranslations("Tickets.detail");
  const rtl = directionForIntlLocale(useLocale()) === "rtl";
  const organizationName = rtl
    ? isolateAuto(rawOrganizationName)
    : rawOrganizationName;

  return (
    <div
      data-resolved-warning
      className="flex min-h-11 items-start gap-2 rounded-xl bg-muted px-4 py-2"
    >
      <TriangleAlert
        aria-hidden="true"
        strokeWidth={1.5}
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <p className="min-w-0 text-[13px] leading-5 font-medium text-foreground">
        {t("resolved", { organizationName })}
      </p>
    </div>
  );
}
