import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { InlineNotice } from "@/components/shared/inline-notice";
import { PageHeader } from "@/components/shared/page-header";
import { RoleDenied } from "@/components/shared/role-denied";
import { SettingsSection } from "@/components/shared/settings-section";
import { buttonVariants } from "@/components/ui/button";
import { OrganizationSettingsForm } from "@/features/organizations/components/organization-settings-form";
import {
  isAdministratorRole,
  ROLE_LABEL_KEYS,
  type OrganizationRole,
} from "@/lib/permissions/roles";
import { bidiIsolatorsFor } from "@/lib/i18n/bidi";
import { getAppLocale } from "@/lib/i18n/request-locale";
import { requireWorkspaceOrganizationPage } from "@/app/_workspace/guards";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

export const dynamic = "force-dynamic";

type SettingsPageProps = {
  mode: WorkspaceMode;
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function WorkspaceSettingsPage({
  mode,
  params,
  searchParams,
}: SettingsPageProps) {
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const showSaved = rawSearchParams.saved === "1";

  // Re-verify independently of the layout (ADR-0015): the page owns the role
  // check and the canonical redirect.
  const { claims, organization, role } = await requireWorkspaceOrganizationPage(
    mode,
    orgSlug,
    {
      path: "/settings",
      searchParams: rawSearchParams,
    },
  );

  if (!isAdministratorRole(role)) {
    return (
      <SettingsForbidden
        organizationName={organization.name}
        organizationSlug={organization.slug}
        role={role}
        mode={mode}
      />
    );
  }

  const t = await getTranslations("Organizations.settings");
  const tAll = await getTranslations();
  const roleLabel = tAll(ROLE_LABEL_KEYS[role]);
  // Isolating an interpolation only matters when the sentence runs RTL;
  // English keeps its exact output.
  const rtl = (await getAppLocale()) === "ar";
  const { auto } = bidiIsolatorsFor(rtl);
  const organizationName = auto(organization.name);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:gap-8 md:p-8">
      <PageHeader title={t("title")} />

      <div className="flex w-full max-w-[720px] flex-col gap-6">
        {showSaved ? (
          <InlineNotice tone="success" title={t("savedTitle")}>
            {t("savedBody")}
          </InlineNotice>
        ) : null}

        {mode === "demo" ? (
          <SettingsSection title={t("form.sectionTitle")}>
            <dl className="flex flex-col gap-3 text-base leading-[1.65]">
              <div className="flex flex-col gap-1">
                <dt className="text-[13px] leading-5 font-medium text-muted-foreground">
                  {t("form.nameLabel")}
                </dt>
                <dd className="text-foreground">{organization.name}</dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-[13px] leading-5 font-medium text-muted-foreground">
                  {t("form.slugLabel")}
                </dt>
                <dd className="text-foreground">{organization.slug}</dd>
              </div>
            </dl>
          </SettingsSection>
        ) : (
          <OrganizationSettingsForm
            viewerId={claims.sub}
            organizationId={organization.id}
            savedName={organization.name}
            savedSlug={organization.slug}
          />
        )}

        <SettingsSection title={t("yourRole")}>
          <p className="text-base leading-[1.65] text-muted-foreground">
            <span className="font-semibold text-foreground">{roleLabel}</span> ·{" "}
            {t("roleExplanation", { organizationName })}
          </p>
        </SettingsSection>
      </div>
    </div>
  );
}

type ForbiddenCopy = {
  title: string;
  explanation: string;
  actionLabel: string;
  note: string;
};

async function SettingsForbidden({
  organizationName: rawOrganizationName,
  organizationSlug,
  role,
  mode,
}: {
  organizationName: string;
  organizationSlug: string;
  role: OrganizationRole;
  mode: WorkspaceMode;
}) {
  const t = await getTranslations("Organizations.settings");
  const rtl = (await getAppLocale()) === "ar";
  const { auto } = bidiIsolatorsFor(rtl);
  const organizationName = auto(rawOrganizationName);

  const copy: ForbiddenCopy =
    role === "customer"
      ? {
          title: t("forbidden.customerTitle"),
          explanation: t("forbidden.customerExplanation", { organizationName }),
          actionLabel: t("forbidden.customerAction"),
          note: t("forbidden.customerNote"),
        }
      : {
          title: t("forbidden.staffTitle"),
          explanation: t("forbidden.staffExplanation", { organizationName }),
          actionLabel: t("forbidden.staffAction"),
          note: t("forbidden.staffNote"),
        };

  return (
    <>
      <h1 className="sr-only">{t("title")}</h1>
      <RoleDenied
        title={copy.title}
        explanation={copy.explanation}
        action={
          <Link
            href={workspacePath(mode, organizationSlug, "/tickets")}
            className={buttonVariants()}
          >
            {copy.actionLabel}
          </Link>
        }
        note={copy.note}
      />
    </>
  );
}
