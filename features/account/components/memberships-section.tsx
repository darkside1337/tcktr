import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { SettingsSection } from "@/components/shared/settings-section";
import { buttonVariants } from "@/components/ui/button";
import { AutoIsolate } from "@/lib/i18n/bidi";
import { directionForIntlLocale } from "@/lib/i18n/locale";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import type { AccountMembership } from "@/features/account/queries";

export function MembershipRow({
  membership,
}: {
  membership: AccountMembership;
}) {
  const t = useTranslations();
  const rtl = directionForIntlLocale(useLocale()) === "rtl";

  return (
    <li
      data-membership-row
      className="flex flex-col gap-1 px-4 py-3 text-[13px] leading-5 text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_120px_100px] sm:items-center sm:gap-4"
    >
      <span className="min-w-0 font-medium break-words text-foreground">
        <span className="sr-only">
          {t("Account.memberships.organisation")}{" "}
        </span>
        {rtl ? (
          <AutoIsolate>{membership.organizationName}</AutoIsolate>
        ) : (
          membership.organizationName
        )}
      </span>
      <span>
        <span className="sr-only">{t("Account.memberships.role")} </span>
        {t(ROLE_LABEL_KEYS[membership.role])}
      </span>
      <span className="font-medium text-success">
        <span className="sr-only">{t("Account.memberships.status")} </span>
        {t("Account.memberships.active")}
      </span>
    </li>
  );
}

export function MembershipsSection({
  memberships,
}: {
  memberships: readonly AccountMembership[];
}) {
  const t = useTranslations("Account");

  return (
    <SettingsSection title={t("memberships.title")}>
      {memberships.length === 0 ? (
        <div
          data-account-empty-memberships
          className="flex flex-col items-start gap-2"
        >
          <p className="text-base leading-[1.65] font-medium text-foreground">
            {t("memberships.emptyTitle")}
          </p>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t("memberships.emptyBody")}
          </p>
          <Link
            href="/organisations"
            className={buttonVariants({
              variant: "outline",
              className: "mt-1 pointer-coarse:h-11",
            })}
          >
            {t("memberships.goToOrganisations")}
          </Link>
        </div>
      ) : (
        <>
          <ul
            aria-label={t("memberships.listLabel")}
            className="m-0 flex list-none flex-col divide-y divide-border rounded-lg border border-border p-0"
          >
            {memberships.map((membership) => (
              <MembershipRow
                key={membership.organizationId}
                membership={membership}
              />
            ))}
          </ul>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t("memberships.rolesNote")}
          </p>
        </>
      )}
    </SettingsSection>
  );
}
