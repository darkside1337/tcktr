import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { InlineNotice } from "@/components/shared/inline-notice";
import { PageHeader } from "@/components/shared/page-header";
import { RoleDenied } from "@/components/shared/role-denied";
import { SettingsSection } from "@/components/shared/settings-section";
import { buttonVariants } from "@/components/ui/button";
import { OrganizationSettingsForm } from "@/features/organizations/components/organization-settings-form";
import {
  isAdministratorRole,
  ROLE_LABELS,
  type OrganizationRole,
} from "@/lib/permissions/roles";
import { requireOrganizationPage } from "@/app/o/[orgSlug]/require-organization-page";

export const dynamic = "force-dynamic";

type SettingsPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SettingsPage({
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
  const { organization, role } = await requireOrganizationPage(orgSlug, {
    path: "/settings",
    searchParams: rawSearchParams,
  });

  if (!isAdministratorRole(role)) {
    return (
      <SettingsForbidden
        organizationName={organization.name}
        organizationSlug={organization.slug}
        role={role}
      />
    );
  }

  const roleLabel = ROLE_LABELS[role];
  const messages = await getMessages();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:gap-8 md:p-8">
      <PageHeader title="Organisation settings" />

      <div className="flex w-full max-w-[720px] flex-col gap-6">
        {showSaved ? (
          <InlineNotice tone="success" title="Settings saved">
            The organisation name and address are up to date.
          </InlineNotice>
        ) : null}

        <NextIntlClientProvider
          messages={{
            Organizations: { Validation: messages.Organizations.Validation },
          }}
        >
          <OrganizationSettingsForm
            organizationId={organization.id}
            savedName={organization.name}
            savedSlug={organization.slug}
          />
        </NextIntlClientProvider>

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

type ForbiddenCopy = {
  title: string;
  explanation: (organizationName: string) => string;
  actionLabel: string;
  note: string;
};

const STAFF_FORBIDDEN_COPY: ForbiddenCopy = {
  title: "Only owners and admins can change settings",
  explanation: (organizationName) =>
    `You are an agent in ${organizationName}. Organisation settings belong to owners and admins. You can still work the queue.`,
  actionLabel: "Back to queue",
  note: "Ask an owner or admin if something needs changing.",
};

const FORBIDDEN_COPY: Record<OrganizationRole, ForbiddenCopy> = {
  owner: STAFF_FORBIDDEN_COPY,
  admin: STAFF_FORBIDDEN_COPY,
  agent: STAFF_FORBIDDEN_COPY,
  customer: {
    title: "Only staff can use this screen",
    explanation: (organizationName) =>
      `You are a customer in ${organizationName}. This screen belongs to owners, admins and agents. Your requests are still available.`,
    actionLabel: "Back to your requests",
    note: "Ask an owner or admin if you need something changed.",
  },
};

function SettingsForbidden({
  organizationName,
  organizationSlug,
  role,
}: {
  organizationName: string;
  organizationSlug: string;
  role: OrganizationRole;
}) {
  const copy = FORBIDDEN_COPY[role];

  return (
    <>
      <h1 className="sr-only">Organisation settings</h1>
      <RoleDenied
        title={copy.title}
        explanation={copy.explanation(organizationName)}
        action={
          <Link
            href={`/o/${organizationSlug}/tickets`}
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
