import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { RoleDenied } from "@/components/shared/role-denied";
import { buttonVariants } from "@/components/ui/button";
import { isolateAuto } from "@/lib/i18n/bidi";
import { directionForIntlLocale } from "@/lib/i18n/locale";

// P-23 in the shell: an agent reads the audit-log boundary, a customer keeps
// the existing staff-route copy. The layout is never the boundary.
export function AuditLogAccessDenied({
  organizationName,
  organizationSlug,
  isAgent,
}: {
  organizationName: string;
  organizationSlug: string;
  isAgent: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = directionForIntlLocale(locale) === "rtl";
  const organization = rtl ? isolateAuto(organizationName) : organizationName;
  const copy = isAgent
    ? {
        title: t("Audit.denied.agentTitle"),
        explanation: t("Audit.denied.agentExplanation", {
          organizationName: organization,
        }),
        action: t("Audit.denied.agentAction"),
        note: t("Audit.denied.agentNote"),
      }
    : {
        title: t("Common.roleDenied.customerTitle"),
        explanation: t("Common.roleDenied.customerExplanation", {
          organizationName: organization,
        }),
        action: t("Common.roleDenied.customerAction"),
        note: t("Common.roleDenied.customerNote"),
      };

  return (
    <>
      <h1 className="sr-only">{t("Audit.title")}</h1>
      <RoleDenied
        title={copy.title}
        explanation={copy.explanation}
        action={
          <Link
            href={`/o/${organizationSlug}/tickets`}
            className={buttonVariants()}
          >
            {copy.action}
          </Link>
        }
        note={copy.note}
      />
    </>
  );
}
