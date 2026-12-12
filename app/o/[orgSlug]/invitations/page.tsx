import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Mail } from "lucide-react";
import { PageHeader } from "../../../../components/shared/page-header";
import { RoleDenied } from "../../../../components/shared/role-denied";
import { StateSurface } from "../../../../components/shared/state-surface";
import { buttonVariants } from "../../../../components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../../components/ui/empty";
import { InvitationCreateForm } from "../../../../features/invitations/components/invitation-create-form";
import { InvitationRow } from "../../../../features/invitations/components/invitation-row";
import {
  InvitationLinkNotice,
  InvitationsPanel,
} from "../../../../features/invitations/components/invitations-panel";
import { InvitationsLoading } from "../../../../features/invitations/components/invitations-loading";
import {
  countInvitationsForClaims,
  listInvitationsForClaims,
} from "../../../../features/invitations/queries";
import { getVerifiedClaims } from "../../../../lib/auth/server";
import type { VerifiedClaims } from "../../../../lib/db/with-user-transaction";
import {
  isAdministratorRole,
  isStaffRole,
} from "../../../../lib/permissions/roles";
import { resolveOrganizationForClaims } from "../../../../lib/tenant/resolve-organization";

export const dynamic = "force-dynamic";

const ADMIN_GRID = {
  gridTemplateColumns: "var(--admin-grid)",
} as React.CSSProperties;

type InvitationsPageProps = {
  params: Promise<{ orgSlug: string }>;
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
      <Empty className="border-0 bg-transparent px-4 py-16">
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon" className="size-10 rounded-full">
            <Mail aria-hidden="true" className="size-5" />
          </EmptyMedia>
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
      className="m-0 min-h-0 list-none p-0"
    >
      {invitations.map((invitation) => (
        <InvitationRow key={invitation.id} invitation={invitation} />
      ))}
    </ul>
  );
}

export default async function InvitationsPage({
  params,
}: InvitationsPageProps) {
  const { orgSlug } = await params;

  const claims = await getVerifiedClaims();
  if (!claims) {
    const next = encodeURIComponent(`/o/${orgSlug}/invitations`);
    redirect(`/login?next=${next}`);
  }

  // Re-verify independently of the layout (ADR-0015): the page owns the role
  // check and the canonical redirect.
  const resolved = await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    redirect(`/o/${organization.slug}/invitations`);
  }

  if (!isAdministratorRole(resolved.membership.role)) {
    if (isStaffRole(resolved.membership.role)) {
      return (
        <>
          <h1 className="sr-only">Invitations</h1>
          <RoleDenied
            title="Only owners and admins can manage invitations"
            explanation={`You are an agent in ${organization.name}. Invitations belong to owners and admins. You can still work the queue.`}
            action={
              <Link
                href={`/o/${organization.slug}/tickets`}
                className={buttonVariants()}
              >
                Back to queue
              </Link>
            }
            note="Ask an owner or admin to invite someone."
          />
        </>
      );
    }

    // The customer branch is built here and becomes reachable when the P4
    // layout renders the customer shell; the layout is never the boundary.
    return (
      <>
        <h1 className="sr-only">Invitations</h1>
        <RoleDenied
          title="Only staff can use this screen"
          explanation={`You are a customer in ${organization.name}. This screen belongs to owners, admins and agents. Your requests are still available.`}
          action={
            <Link
              href={`/o/${organization.slug}/tickets`}
              className={buttonVariants()}
            >
              Back to your requests
            </Link>
          }
          note="Ask an owner or admin if you need something changed."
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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:gap-8 md:p-8">
      <PageHeader
        title="Invitations"
        meta={invitationCountLabel(total)}
        actions={
          <Link
            href="#create-invitation"
            className={buttonVariants({
              className: "w-full md:w-auto [@media(pointer:coarse)]:h-11",
            })}
          >
            Create invitation
          </Link>
        }
      />

      <InvitationsPanel organizationId={organization.id}>
        <div
          id="create-invitation"
          data-invitation-create
          className="w-full max-w-[720px] scroll-mt-24"
        >
          <InvitationCreateForm organizationId={organization.id} />
        </div>

        <InvitationLinkNotice />

        <section
          aria-labelledby="invitations-heading"
          data-invitations-list
          style={ADMIN_GRID}
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
        >
          <h2 id="invitations-heading" className="sr-only">
            Invitations
          </h2>
          <div
            style={ADMIN_GRID}
            className="hidden h-10 items-center gap-4 border-b border-border bg-surface-container px-4 text-[13px] leading-5 font-semibold text-muted-foreground md:grid"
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
