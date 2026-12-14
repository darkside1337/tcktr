import { notFound } from "next/navigation";
import { requireTicketPage } from "../require-ticket-page";
import { MessageEntry } from "../../../../../features/conversations/components/message-entry";
import { ReplyComposerLive } from "../../../../../features/conversations/components/reply-composer-live";
import { StaffClosedNoticeLive } from "../../../../../features/conversations/components/staff-closed-notice-live";
import { StaffTicketFailure } from "../../../../../features/conversations/components/staff-ticket-failure";
import { StatusActionLive } from "../../../../../features/conversations/components/status-action-live";
import { StaffTicketHead } from "../../../../../features/conversations/components/staff-ticket-head";
import {
  TicketDetailsAction,
  TicketRail,
  TicketSummary,
  type AssignmentProps,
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
import { ResolvedWarning } from "../../../../../features/tickets/components/resolved-warning";
import { TicketHead } from "../../../../../features/tickets/components/ticket-head";
import {
  getStaffTicketDetail,
  getTicketDetail,
  listAssignableStaff,
  type AssigneeOption,
  type StaffTicketDetail,
  type TicketDetail,
} from "../../../../../features/tickets/queries";
import { isStaffRole } from "../../../../../lib/permissions/roles";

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
  reviewHref,
}: {
  organizationSlug: string;
  detail: TicketDetail;
  messages: PublicMessage[];
  initialIdempotencyKey: string;
  reviewHref: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:py-8">
      <TicketHead
        ticket={detail}
        back={<BackToRequests organizationSlug={organizationSlug} />}
      />

      <section
        aria-label="Conversation"
        className="flex min-h-0 flex-1 flex-col px-4 pt-2 md:px-0 md:pt-3"
      >
        <ul className="m-0 flex list-none flex-col gap-3 p-0 md:gap-6">
          {messages.map((message) => (
            <MessageEntry key={message.id} message={message} />
          ))}
        </ul>
      </section>

      <div className="sticky bottom-0 z-10 mt-auto bg-background pt-3">
        {detail.status === "closed" ? (
          <div className="px-4 pb-4 md:px-0 md:pb-0">
            <RequestClosedNotice />
          </div>
        ) : (
          <>
            {detail.status === "resolved" ? (
              <div className="mx-4 mb-4 md:mx-6">
                <ResolvedWarning />
              </div>
            ) : null}
            <RequestComposerLive
              orgSlug={organizationSlug}
              ticketId={detail.id}
              version={detail.version}
              reviewHref={reviewHref}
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
  reviewHref,
  assignment,
}: {
  organizationSlug: string;
  detail: StaffTicketDetail;
  messages: ThreadMessage[];
  backHref: string;
  initialIdempotencyKey: string;
  reviewHref: string;
  assignment: AssignmentProps;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StaffTicketHead
        ticket={detail}
        backHref={backHref}
        detailsAction={
          <TicketDetailsAction ticket={detail} assignment={assignment} />
        }
      />

      <TicketSummary ticket={detail} />

      <StatusActionLive
        status={detail.status}
        orgSlug={organizationSlug}
        ticketId={detail.id}
        version={detail.version}
        reviewHref={reviewHref}
      />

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

            <StaffClosedNoticeLive
              closed={detail.status === "closed"}
              orgSlug={organizationSlug}
              ticketId={detail.id}
              version={detail.version}
              reviewHref={reviewHref}
            >
              <ReplyComposerLive
                orgSlug={organizationSlug}
                ticketId={detail.id}
                version={detail.version}
                reviewHref={reviewHref}
                initialIdempotencyKey={initialIdempotencyKey}
              />
            </StaffClosedNoticeLive>
          </section>

          <TicketRail ticket={detail} assignment={assignment} />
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
        reviewHref={customerRetryHref}
      />
    );
  }

  if (!isStaffRole(role)) {
    notFound();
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

  // A failed staff list must not break the page or mislabel the current
  // assignee: the control falls back to the value the ticket already has.
  let assignableStaff: AssigneeOption[] = [];
  let staffListFailed = false;
  try {
    assignableStaff = await listAssignableStaff(claims, organization.id);
  } catch {
    staffListFailed = true;
  }

  return (
    <StaffTicketDetailView
      organizationSlug={organization.slug}
      detail={detail}
      messages={messages}
      backHref={queueBackHref(organization.slug, from)}
      initialIdempotencyKey={replyIdempotencyKey}
      reviewHref={retryHref}
      assignment={{
        orgSlug: organization.slug,
        assignableStaff,
        staffListFailed,
        currentUserId: claims.sub,
        role,
        reviewHref: retryHref,
      }}
    />
  );
}
