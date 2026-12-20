import Link from "next/link";
import { Suspense } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { RoleDenied } from "@/components/shared/role-denied";
import { StateSurface } from "@/components/shared/state-surface";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { InvitationCreateRegion } from "@/features/invitations/components/invitation-create-region";
import { InvitationRow } from "@/features/invitations/components/invitation-row";
import { InvitationsPanel } from "@/features/invitations/components/invitations-panel";
import { InvitationsLoading } from "@/features/invitations/components/invitations-loading";
import {
  countInvitationsForClaims,
  listInvitationsForClaims,
} from "@/features/invitations/queries";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import { isAdministratorRole, isStaffRole } from "@/lib/permissions/roles";
import { requireOrganizationPage } from "@/app/o/[orgSlug]/require-organization-page";

export const dynamic = "force-dynamic";

const ADMIN_GRID = {
  gridTemplateColumns: "var(--admin-grid)",
} as React.CSSProperties;

// DESIGN §Admin tables: the six-column grid is set per table, never assumed.
const ADMIN_GRID_VARIABLE = {
  "--admin-grid": "minmax(0, 1fr) 148px 132px 112px 128px 56px",
} as React.CSSProperties;

type InvitationsPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function invitationCountLabel(total: number | null): string | undefined {
  if (total === null) return undefined;
  return total === 1 ? "1 invitation" : `${total} invitations`;
}

async function InvitationList({
  claims,
  organizationId,
  organizationSlug,
}: {
  claims: VerifiedClaims;
  organizationId: string;
  organizationSlug: string;
}) {
  let invitations: Awaited<ReturnType<typeof listInvitationsForClaims>>;
  try {
    invitations = await listInvitationsForClaims(claims, organizationId);
  } catch {
    return (
      <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
        <StateSurface
          size="inline"
          icon="alert"
          title="Invitations could not be loaded"
          explanation="Nothing has changed. Your invitation form is still filled in."
          actions={
            <a
              href={`/o/${organizationSlug}/invitations`}
              className={buttonVariants()}
            >
              Try again
            </a>
          }
        />
      </div>
    );
  }

  if (invitations.length === 0) {
    return (
      <Empty className="border-0 bg-transparent px-4 py-[58px]">
        <EmptyHeader className="max-w-md">
          <EmptyTitle className="text-[22px] leading-[30px]">
            No invitations yet
          </EmptyTitle>
          <EmptyDescription className="text-[13px] leading-5">
            Invitations you send stay here with their status until they are
            accepted or revoked.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-md">
          <Link
            href="#create-invitation"
            className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
          >
            Create invitation
          </Link>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <ul
      aria-labelledby="invitations-heading"
      className="m-0 flex min-h-0 list-none flex-col gap-2 p-0 min-[900px]:block"
    >
      {invitations.map((invitation) => (
        <InvitationRow key={invitation.id} invitation={invitation} />
      ))}
    </ul>
  );
}

export default async function InvitationsPage({
  params,
  searchParams,
}: InvitationsPageProps) {
  const [{ orgSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  // Re-verify independently of the layout (ADR-0015): the page owns the role
  // check and the canonical redirect.
  const { claims, organization, role } = await requireOrganizationPage(
    orgSlug,
    {
      path: "/invitations",
      searchParams: rawSearchParams,
    },
  );

  if (!isAdministratorRole(role)) {
    const isAgent = isStaffRole(role);
    const copy = isAgent
      ? {
          title: "Only owners and admins can manage invitations",
          explanation: `You are an agent in ${organization.name}. Invitations belong to owners and admins. You can still work the queue.`,
          action: "Back to queue",
          note: "Ask an owner or admin to invite someone.",
        }
      : {
          title: "Only staff can use this screen",
          explanation: `You are a customer in ${organization.name}. This screen belongs to owners, admins and agents. Your requests are still available.`,
          action: "Back to your requests",
          note: "Ask an owner or admin if you need something changed.",
        };

    // The customer branch is built here and becomes reachable when the P4
    // layout renders the customer shell; the layout is never the boundary.
    return (
      <>
        <h1 className="sr-only">Invitations</h1>
        <RoleDenied
          title={copy.title}
          explanation={copy.explanation}
          action={
            <Link
              href={`/o/${organization.slug}/tickets`}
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

  let total: number | null = null;
  try {
    total = await countInvitationsForClaims(claims, organization.id);
  } catch {
    total = null;
  }

  // The create form validates in the browser, so it receives only the
  // Validation slice it renders; the page keeps the full server catalog.
  const messages = await getMessages();
  const createFormMessages = {
    Invitations: { Validation: messages.Invitations.Validation },
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
      <PageHeader
        title="Invitations"
        meta={invitationCountLabel(total)}
        className="mb-6 md:mb-8"
      />

      <InvitationsPanel organizationId={organization.id}>
        <NextIntlClientProvider messages={createFormMessages}>
          <InvitationCreateRegion organizationId={organization.id} />
        </NextIntlClientProvider>

        <section
          aria-labelledby="invitations-heading"
          data-invitations-list
          style={ADMIN_GRID_VARIABLE}
          className="mt-6 flex min-h-0 flex-col min-[900px]:overflow-hidden min-[900px]:rounded-xl min-[900px]:border min-[900px]:border-border min-[900px]:bg-card"
        >
          <h2 id="invitations-heading" className="sr-only">
            Invitations
          </h2>
          <div
            data-admin-header
            style={ADMIN_GRID}
            className="hidden h-10 items-center gap-4 border-b border-border bg-surface-container px-4 text-[13px] leading-5 font-semibold text-muted-foreground min-[900px]:grid"
          >
            <span>Recipient</span>
            <span>Role</span>
            <span>Status</span>
            <span>Sent</span>
            <span>Expires</span>
            <span className="sr-only">Actions</span>
          </div>

          <Suspense fallback={<InvitationsLoading />}>
            <InvitationList
              claims={claims}
              organizationId={organization.id}
              organizationSlug={organization.slug}
            />
          </Suspense>
        </section>
      </InvitationsPanel>
    </div>
  );
}
