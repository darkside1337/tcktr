import { notFound } from "next/navigation";
import { requireTicketPage } from "../require-ticket-page";
import { MessageEntry } from "../../../../../features/conversations/components/message-entry";
import { ReplyComposerLive } from "../../../../../features/conversations/components/reply-composer-live";
import { StaffClosedNotice } from "../../../../../features/conversations/components/staff-closed-notice";
import { StaffTicketFailure } from "../../../../../features/conversations/components/staff-ticket-failure";
import { StaffTicketHead } from "../../../../../features/conversations/components/staff-ticket-head";
import {
  TicketDetailsAction,
  TicketRail,
  TicketSummary,
} from "../../../../../features/conversations/components/ticket-details";
import {
  listPublicMessages,
  listThreadMessages,
  type PublicMessage,
  type ThreadMessage,
} from "../../../../../features/conversations/queries";
import { BackToRequests } from "../../../../../features/tickets/components/back-to-requests";
import { RequestClosedNotice } from "../../../../../features/tickets/components/request-closed-notice";
import { RequestComposerLive } from "../../../../../features/tickets/components/request-composer-live";
import { RequestDetailFailure } from "../../../../../features/tickets/components/request-detail-failure";
import { TicketHead } from "../../../../../features/tickets/components/ticket-head";
import {
  getStaffTicketDetail,
  getTicketDetail,
  type StaffTicketDetail,
  type TicketDetail,
} from "../../../../../features/tickets/queries";
import { QuietAction } from "../../../../../components/shared/quiet-action";

export const dynamic = "force-dynamic";

type TicketDetailPageProps = {
  params: Promise<{ orgSlug: string; ticketNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function parseTicketNumber(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function queueBackHref(
  organizationSlug: string,
  from: string | undefined,
): string {
  const queueHref = `/o/${organizationSlug}/tickets`;
  if (from && (from === queueHref || from.startsWith(`${queueHref}?`))) {
    return from;
  }
  return queueHref;
}

function CustomerTicketDetail({
  organizationSlug,
  detail,
  messages,
  initialIdempotencyKey,
}: {
  organizationSlug: string;
  detail: TicketDetail;
  messages: PublicMessage[];
  initialIdempotencyKey: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 pt-8 md:gap-8 md:px-0 md:py-8">
      <BackToRequests organizationSlug={organizationSlug} />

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
          <>
            {detail.status === "resolved" ? (
              <div
                data-resolved-warning
                className="mb-3 rounded-xl border border-border bg-muted px-4 py-3"
              >
                <p className="text-[13px] leading-5 font-medium text-foreground">
                  Replying reopens this request
                </p>
                <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  Your reply moves it back to Open.
                </p>
              </div>
            ) : null}
            <RequestComposerLive
              orgSlug={organizationSlug}
              ticketId={detail.id}
              initialIdempotencyKey={initialIdempotencyKey}
            />
          </>
        )}
      </div>
    </div>
  );
}

function StaffTicketDetailView({
  organizationSlug,
  detail,
  messages,
  backHref,
  initialIdempotencyKey,
}: {
  organizationSlug: string;
  detail: StaffTicketDetail;
  messages: ThreadMessage[];
  backHref: string;
  initialIdempotencyKey: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StaffTicketHead
        ticket={detail}
        backHref={backHref}
        detailsAction={<TicketDetailsAction ticket={detail} />}
      />

      <TicketSummary ticket={detail} />

      {detail.status === "closed" ? null : (
        <div className="flex flex-col items-end px-4 md:hidden">
          <QuietAction disabled className="h-11">
            Close ticket
          </QuietAction>
          <p className="text-[13px] leading-5 text-muted-foreground">
            Changing the status arrives in a later release.
          </p>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col px-0 md:px-8 md:pb-8">
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <section
            aria-label="Conversation"
            className="flex min-h-0 flex-1 flex-col md:overflow-hidden md:rounded-xl md:border md:border-border md:bg-card"
          >
            <div className="hidden shrink-0 items-center border-b border-border px-6 py-2 xl:flex">
              <h2 className="text-base leading-6 font-semibold text-foreground">
                Conversation
              </h2>
            </div>

            <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-3 md:gap-6 md:px-0 md:py-4 xl:px-6">
              {messages.map((message) => (
                <MessageEntry key={message.id} message={message} />
              ))}
            </ul>

            {detail.status === "closed" ? (
              <StaffClosedNotice />
            ) : (
              <div className="shrink-0 bg-card">
                <ReplyComposerLive
                  orgSlug={organizationSlug}
                  ticketId={detail.id}
                  initialIdempotencyKey={initialIdempotencyKey}
                />
              </div>
            )}
          </section>

          <TicketRail ticket={detail} />
        </div>
      </div>
    </div>
  );
}

export default async function TicketDetailPage({
  params,
  searchParams,
}: TicketDetailPageProps) {
  const { orgSlug, ticketNumber: rawTicketNumber } = await params;
  const ticketNumber = parseTicketNumber(rawTicketNumber);
  if (ticketNumber === null) {
    notFound();
  }

  const query = await searchParams;
  const { claims, organization, role } = await requireTicketPage(
    orgSlug,
    `/${ticketNumber}`,
    query,
  );

  // Server-rendered so a hydrated reply always carries a valid key and cannot
  // race the mount-time key generation. The draft lives in React state, so a
  // pre-hydration (no-JS) POST sends an empty body and is not supported.
  const replyIdempotencyKey = crypto.randomUUID();

  const from = typeof query.from === "string" ? query.from : undefined;
  const retryQuery = from ? `?from=${encodeURIComponent(from)}` : "";
  const retryHref = `/o/${organization.slug}/tickets/${ticketNumber}${retryQuery}`;

  if (role === "customer") {
    const customerRetryHref = `/o/${organization.slug}/tickets/${ticketNumber}`;
    let detail: TicketDetail | null;
    try {
      detail = await getTicketDetail(claims, organization.id, ticketNumber);
    } catch {
      return <RequestDetailFailure retryHref={customerRetryHref} />;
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
      return <RequestDetailFailure retryHref={customerRetryHref} />;
    }

    return (
      <CustomerTicketDetail
        organizationSlug={organization.slug}
        detail={detail}
        messages={messages}
        initialIdempotencyKey={replyIdempotencyKey}
      />
    );
  }

  let detail: StaffTicketDetail | null;
  try {
    detail = await getStaffTicketDetail(claims, organization.id, ticketNumber);
  } catch {
    return <StaffTicketFailure retryHref={retryHref} />;
  }

  if (!detail) {
    notFound();
  }

  let messages: ThreadMessage[];
  try {
    messages = await listThreadMessages(claims, organization.id, detail.id);
  } catch {
    return <StaffTicketFailure retryHref={retryHref} />;
  }

  return (
    <StaffTicketDetailView
      organizationSlug={organization.slug}
      detail={detail}
      messages={messages}
      backHref={queueBackHref(organization.slug, from)}
      initialIdempotencyKey={replyIdempotencyKey}
    />
  );
}
