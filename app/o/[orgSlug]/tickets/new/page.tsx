import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getVerifiedClaims } from "../../../../../lib/auth/server";
import { resolveOrganizationForClaims } from "../../../../../lib/tenant/resolve-organization";
import { CreateTicketForm } from "../../../../../features/tickets/components/create-ticket-form";
import { RequestHead } from "../../../../../features/tickets/components/request-head";

export const dynamic = "force-dynamic";

type NewTicketPageProps = {
  params: Promise<{ orgSlug: string }>;
};

export default async function NewTicketPage({ params }: NewTicketPageProps) {
  const { orgSlug } = await params;

  const claims = await getVerifiedClaims();
  if (!claims) {
    // The layout intercepts a signed-out visit; this branch is defensive.
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  // Re-verify independently of the layout (ADR-0015). This is the real
  // customer-only check, and the canonical slug redirect is the page's.
  const resolved = await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    redirect(`/o/${organization.slug}/tickets/new`);
  }

  if (resolved.membership.role !== "customer") {
    notFound();
  }

  // One key per rendered form; the action reads it from the hidden input so a
  // duplicate submit and a replay resolve to the original ticket.
  const idempotencyKey = crypto.randomUUID();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 pt-8 md:gap-8 md:px-0 md:py-8">
      <Link
        href={`/o/${organization.slug}/tickets`}
        className="inline-flex h-9 w-fit items-center gap-2 rounded-full px-2 text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to your requests
      </Link>

      <RequestHead />

      <CreateTicketForm
        organizationSlug={organization.slug}
        idempotencyKey={idempotencyKey}
      />
    </div>
  );
}
