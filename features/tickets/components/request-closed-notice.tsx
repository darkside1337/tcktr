import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { isolateAuto } from "@/lib/i18n/bidi";
import { directionForIntlLocale } from "@/lib/i18n/locale";

// A closed request keeps its conversation readable and replaces the composer
// with this pinned full-width panel. Reopening is staff-only on P-10; the
// customer's exit is a secondary link to a new request on P-12. The caller
// supplies `newRequestHref` built from the validated organisation slug
// (`/o/${organizationSlug}/tickets/new`) so the link can never carry a slug
// from user input; omitted, the panel renders without the link.
export function RequestClosedNotice({
  organizationName: rawOrganizationName = "Northwind",
  newRequestHref,
}: {
  organizationName?: string;
  newRequestHref?: string;
}) {
  const t = useTranslations("Tickets.detail.closed");
  const rtl = directionForIntlLocale(useLocale()) === "rtl";
  const organizationName = rtl
    ? isolateAuto(rawOrganizationName)
    : rawOrganizationName;

  return (
    <section
      data-request-closed-notice
      aria-labelledby="request-closed-title"
      className="rounded-xl border border-border bg-muted p-4"
    >
      <p
        id="request-closed-title"
        className="text-base leading-[1.65] text-foreground"
      >
        {t("notice", { organizationName })}
      </p>
      {newRequestHref ? (
        <Link
          href={newRequestHref}
          className={`${buttonVariants({ variant: "secondary" })} mt-3 max-md:w-full`}
        >
          {t("newRequest")}
        </Link>
      ) : null}
    </section>
  );
}
