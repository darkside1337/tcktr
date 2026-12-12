import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { InlineNotice } from "../../../../components/shared/inline-notice";
import { PageHeader } from "../../../../components/shared/page-header";
import { SettingsSection } from "../../../../components/shared/settings-section";
import { StateSurface } from "../../../../components/shared/state-surface";
import { buttonVariants } from "../../../../components/ui/button";
import { OrganizationSettingsForm } from "../../../../features/organizations/components/organization-settings-form";
import { getVerifiedClaims } from "../../../../lib/auth/server";
import {
  isAdministratorRole,
  isStaffRole,
  ROLE_LABELS,
} from "../../../../lib/permissions/roles";
import { resolveOrganizationForClaims } from "../../../../lib/tenant/resolve-organization";

export const dynamic = "force-dynamic";

type SettingsPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SettingsPage({
  params,
  searchParams,
}: SettingsPageProps) {
  const { orgSlug } = await params;
  const { saved } = await searchParams;
  const showSaved = saved === "1";

  const claims = await getVerifiedClaims();
  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/settings`);
    redirect(`/login?next=${next}`);
  }

  // Re-verify independently of the layout (ADR-0015): the page owns the role
  // check and the canonical redirect.
  const resolved = await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved || !isStaffRole(resolved.membership.role)) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    const query = showSaved ? "?saved=1" : "";
    redirect(`/o/${organization.slug}/settings${query}`);
  }

  if (!isAdministratorRole(resolved.membership.role)) {
    return (
      <SettingsForbidden
        organizationName={organization.name}
        organizationSlug={organization.slug}
      />
    );
  }

  const roleLabel = ROLE_LABELS[resolved.membership.role];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:gap-8 md:p-8">
      <PageHeader title="Organisation settings" />

      <div className="flex w-full max-w-[720px] flex-col gap-6">
        {showSaved ? (
          <InlineNotice tone="success" title="Settings saved">
            The organisation name and address are up to date.
          </InlineNotice>
        ) : null}

        <OrganizationSettingsForm
          organizationId={organization.id}
          savedName={organization.name}
          savedSlug={organization.slug}
          showSaved={showSaved}
        />

        <SettingsSection title="Your role">
          <p className="text-base leading-[1.65] text-muted-foreground">
            <span className="font-semibold text-foreground">{roleLabel}</span> ·
            You can change every setting in {organization.name}.
          </p>
        </SettingsSection>
      </div>
    </div>
  );
}

function SettingsForbidden({
  organizationName,
  organizationSlug,
}: {
  organizationName: string;
  organizationSlug: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
      <h1 className="sr-only">Organisation settings</h1>
      <div className="flex min-h-[336px] flex-1 items-center justify-center rounded-xl border border-border bg-card p-4 md:p-8">
        <StateSurface
          size="inline"
          icon="lock"
          title="Only owners and admins can change settings"
          explanation={`You are an agent in ${organizationName}. Organisation settings belong to owners and admins. You can still work the queue.`}
          actions={
            <Link
              href={`/o/${organizationSlug}/tickets`}
              className={buttonVariants()}
            >
              Back to queue
            </Link>
          }
          note="Ask an owner or admin if something needs changing."
        />
      </div>
    </div>
  );
}
