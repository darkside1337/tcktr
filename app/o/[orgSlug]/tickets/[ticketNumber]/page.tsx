import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getVerifiedClaims } from "../../../../../lib/auth/server";
import { resolveOrganizationForClaims } from "../../../../../lib/tenant/resolve-organization";
import { MessageEntry } from "../../../../../features/conversations/components/message-entry";
import { listPublicMessages } from "../../../../../features/conversations/queries";
import { RequestClosedNotice } from "../../../../../features/tickets/components/request-closed-notice";
import { RequestComposer } from "../../../../../features/tickets/components/request-composer";
import { RequestDetailFailure } from "../../../../../features/tickets/components/request-detail-failure";
import { TicketHead } from "../../../../../features/tickets/components/ticket-head";
import {
  getTicketDetail,
  type TicketDetail,
} from "../../../../../features/tickets/queries";
import type { PublicMessage } from "../../../../../features/conversations/queries";

export const dynamic = "force-dynamic";

type TicketDetailPageProps = {
  params: Promise<{ orgSlug: string; ticketNumber: string }>;
};

function parseTicketNumber(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export default async function TicketDetailPage({
  params,
}: TicketDetailPageProps) {
  const { orgSlug, ticketNumber: rawTicketNumber } = await params;
  const ticketNumber = parseTicketNumber(rawTicketNumber);
  if (ticketNumber === null) {
    notFound();
  }

  const claims = await getVerifiedClaims();
  if (!claims) {
    // The layout intercepts a signed-out visit; this branch is defensive and
    // keeps the same P-09 return the shared layout uses.
    const next = encodeURIComponent(`/o/${orgSlug}/tickets`);
    redirect(`/login?next=${next}`);
  }

  // Re-verify independently of the layout (ADR-0015): the customer-only rule
  // and the canonical slug redirect both live on the page.
  const resolved = await resolveOrganizationForClaims(claims, orgSlug);
  if (!resolved) {
    notFound();
  }

  const organization = resolved.organization;
  if (resolved.requestedSlug !== organization.slug) {
    redirect(`/o/${organization.slug}/tickets/${ticketNumber}`);
  }

  if (resolved.membership.role !== "customer") {
    notFound();
  }

  const retryHref = `/o/${organization.slug}/tickets/${ticketNumber}`;

  let detail: TicketDetail | null;
  try {
    detail = await getTicketDetail(claims, organization.id, ticketNumber);
  } catch {
    return <RequestDetailFailure retryHref={retryHref} />;
  }

  // Another customer's, another organisation's or an unknown number resolves
  // to the same P-21 as a non-member.
  if (!detail) {
    notFound();
  }

  let messages: PublicMessage[];
  try {
    messages = await listPublicMessages(claims, organization.id, detail.id);
  } catch {
    return <RequestDetailFailure retryHref={retryHref} />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 pt-8 md:gap-8 md:px-0 md:py-8">
      <Link
        href={`/o/${organization.slug}/tickets`}
        className="inline-flex h-9 w-fit items-center gap-2 rounded-full px-2 text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to your requests
      </Link>

      <TicketHead ticket={detail} />

      {messages.length > 0 ? (
        <section
          aria-label="Conversation"
          className="overflow-hidden rounded-xl border border-border bg-card"
        >
          <ul className="m-0 list-none p-0">
            {messages.map((message) => (
              <MessageEntry key={message.id} message={message} />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-auto sticky bottom-0 bg-background pt-4">
        {detail.status === "closed" ? (
          <RequestClosedNotice />
        ) : (
          <RequestComposer />
        )}
      </div>
    </div>
  );
}
