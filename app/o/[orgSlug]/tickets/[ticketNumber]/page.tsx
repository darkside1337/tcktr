import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { requireTicketPage } from "@/app/o/[orgSlug]/tickets/require-ticket-page";
import {
  Step1Guide,
  Step2Guide,
  Step3Reveal,
} from "@/features/demo/components/guide-panels";
import {
  deriveCustomerGuideStep,
  deriveStaffGuideStep,
} from "@/features/demo/components/guide-state";
import { DEMO_MISSION_TICKET } from "@/features/demo/domain";
import { getDemoRequestContext } from "@/features/demo/server/guard";
import { isDemoEnabled, isDemoUploadsEnabled } from "@/lib/demo/config";
import { ReplyComposerLive } from "@/features/conversations/components/reply-composer-live";
import type { ReplyVisibility } from "@/features/conversations/schemas";
import { StaffThread } from "@/features/conversations/components/staff-thread";
import { StaffClosedNoticeLive } from "@/features/conversations/components/staff-closed-notice-live";
import { StaffTicketFailure } from "@/features/conversations/components/staff-ticket-failure";
import { StatusActionLive } from "@/features/conversations/components/status-action-live";
import { StaffChangeStatusTrigger } from "@/features/conversations/components/staff-change-status-trigger";
import { StaffTicketHead } from "@/features/conversations/components/staff-ticket-head";
import { ClearTicketDrafts } from "@/lib/drafts/clear-ticket-drafts";
import {
  TicketDetailsAction,
  TicketRail,
  TicketSummary,
  type AssignmentProps,
} from "@/features/conversations/components/ticket-details";
import {
  listPublicMessages,
  listThreadMessages,
  type PublicMessage,
  type ThreadMessage,
  type ThreadPage,
} from "@/features/conversations/queries";
import { listTicketEvents } from "@/features/audit/queries";
import type { TicketHistoryEvent } from "@/features/audit/domain";
import { BackToRequests } from "@/features/tickets/components/back-to-requests";
import { CustomerThread } from "@/features/tickets/components/customer-thread";
import { RequestClosedNotice } from "@/features/tickets/components/request-closed-notice";
import { RequestComposerLive } from "@/features/tickets/components/request-composer-live";
import { RequestDetailFailure } from "@/features/tickets/components/request-detail-failure";
import { ResolvedWarning } from "@/features/tickets/components/resolved-warning";
import { TicketHead } from "@/features/tickets/components/ticket-head";
import {
  getStaffTicketDetail,
  getTicketDetail,
  listAssignableStaff,
  type AssigneeOption,
  type StaffTicketDetail,
  type TicketDetail,
} from "@/features/tickets/queries";
import { parseTicketNumberParam } from "@/features/tickets/schemas";
import { isStaffRole } from "@/lib/permissions/roles";

export const dynamic = "force-dynamic";

type TicketDetailPageProps = {
  params: Promise<{ orgSlug: string; ticketNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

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
  organizationName,
  detail,
  messages,
  events,
  hasMore,
  nextCursor,
  initialIdempotencyKey,
  reviewHref,
  viewerId,
  uploadsOff,
  uploadsOffLabel,
  guideStep,
  guideTourFreeHref,
}: {
  organizationSlug: string;
  organizationName: string;
  detail: TicketDetail;
  messages: PublicMessage[];
  events: TicketHistoryEvent[];
  hasMore: boolean;
  nextCursor: string | null;
  initialIdempotencyKey: string;
  reviewHref: string;
  viewerId: string;
  uploadsOff: boolean;
  uploadsOffLabel: string;
  guideStep: "step1" | "step3" | null;
  guideTourFreeHref: string | null;
}) {
  const t = useTranslations("Tickets.detail");
  const hasGuide = Boolean(guideStep && guideTourFreeHref);
  // Bounded-height column, scoped to this route so the shared shell keeps
  // its page scroll for every other screen. Both shells use a fixed
  // h-14 (3.5rem) header, so the column is exactly the first viewport:
  // on phones it is fixed and the thread is the scroller with the footer
  // pinned; from md up it is content-sized up to the same cap, so short
  // threads keep the composer in flow under the last message and long
  // threads cap with the thread scrolling internally instead of the
  // footer painting over the last entry. Guided steps use natural page flow
  // so the guide, thread and composer all stay readable; flex order places
  // the guide first visually while keeping the ticket h1 before the guide h2
  // in the DOM.
  return (
    <div
      className={
        hasGuide
          ? "flex min-h-0 flex-col md:py-8"
          : "flex h-[calc(100svh-3.5rem)] min-h-0 flex-col md:h-auto md:max-h-[calc(100svh-3.5rem)] md:py-8"
      }
    >
      <div className={hasGuide ? "order-2 flex-none" : "contents"}>
        <TicketHead
          ticket={detail}
          back={<BackToRequests organizationSlug={organizationSlug} />}
        />
      </div>

      {guideStep && guideTourFreeHref ? (
        <div className="order-1 shrink-0 px-4 pt-2 pb-3 md:px-0 md:pt-0 md:pb-4">
          {guideStep === "step3" ? (
            <Step3Reveal />
          ) : (
            <Step1Guide tourFreeHref={guideTourFreeHref} />
          )}
        </div>
      ) : null}

      <section
        aria-label={t("conversation")}
        className={
          hasGuide
            ? "order-3 flex flex-col px-4 pt-2 md:px-0 md:pt-3 [&>div]:flex-none [&_[data-customer-thread]]:flex-none [&_[data-customer-thread]]:overflow-visible"
            : "flex min-h-0 flex-1 flex-col px-4 pt-2 md:px-0 md:pt-3"
        }
      >
        <CustomerThread
          orgSlug={organizationSlug}
          ticketId={detail.id}
          messages={messages}
          events={events}
          hasMore={hasMore}
          nextCursor={nextCursor}
        />
      </section>

      <div
        className={
          hasGuide
            ? "order-4 shrink-0 bg-background pt-3"
            : "shrink-0 bg-background pt-3"
        }
      >
        {detail.status === "closed" ? (
          <div className="px-4 pb-4 md:px-0 md:pb-0">
            <ClearTicketDrafts
              viewerId={viewerId}
              orgSlug={organizationSlug}
              ticketId={detail.id}
            />
            <RequestClosedNotice
              organizationName={organizationName}
              newRequestHref={`/o/${organizationSlug}/tickets/new`}
            />
          </div>
        ) : (
          <>
            {detail.status === "resolved" ? (
              <div className="mx-4 mb-4 md:mx-6">
                <ResolvedWarning organizationName={organizationName} />
              </div>
            ) : null}
            <RequestComposerLive
              orgSlug={organizationSlug}
              ticketId={detail.id}
              viewerId={viewerId}
              version={detail.version}
              reviewHref={reviewHref}
              initialIdempotencyKey={initialIdempotencyKey}
              attachmentsOff={uploadsOff}
              attachmentsOffLabel={uploadsOffLabel}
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
  events,
  hasMore,
  nextCursor,
  backHref,
  initialIdempotencyKeys,
  reviewHref,
  assignment,
  viewerId,
  uploadsOff,
  uploadsOffLabel,
  guideStep,
  guideTourFreeHref,
}: {
  organizationSlug: string;
  detail: StaffTicketDetail;
  messages: ThreadMessage[];
  events: TicketHistoryEvent[];
  hasMore: boolean;
  nextCursor: string | null;
  backHref: string;
  initialIdempotencyKeys: Record<ReplyVisibility, string>;
  reviewHref: string;
  assignment: AssignmentProps;
  viewerId: string;
  uploadsOff: boolean;
  uploadsOffLabel: string;
  guideStep: "step2" | null;
  guideTourFreeHref: string | null;
}) {
  // The rail and sheet Attachments sections list available attachments from
  // the loaded thread pages in thread order; older pages add their attachments
  // to the stream but not to this server-rendered rail. Staff-only surface:
  // internal-note files are included here and never reach the customer page,
  // which receives only its public messages. Ticket history is the thread's
  // merged event lines, not a rail section.
  const ticketAttachments = messages.flatMap((message) => message.attachments);
  const t = useTranslations("Tickets.staffDetail");
  const hasGuide = guideStep === "step2" && Boolean(guideTourFreeHref);
  const expiredDesktopClasses =
    "[&:has([data-reply-expired])_[data-change-status]]:xl:hidden [&:has([data-reply-expired])_[data-rail-change]]:xl:hidden [&:has([data-reply-expired])_[data-rail-close-ticket]]:xl:hidden [&:has([data-reply-expired])_[data-rail-editor]]:xl:hidden [&:has([data-reply-expired])_[data-staff-thread]]:xl:hidden [&:has([data-reply-expired])_[data-staff-closed-notice-live]]:xl:flex [&:has([data-reply-expired])_[data-staff-closed-notice-live]]:xl:min-h-0 [&:has([data-reply-expired])_[data-staff-closed-notice-live]]:xl:flex-1 [&:has([data-reply-expired])_[data-staff-closed-notice-live]]:xl:flex-col [&:has([data-reply-expired])_[data-staff-closed-notice-live]]:xl:justify-center [&:has([data-reply-expired])_[data-staff-closed-notice-live]]:xl:overflow-y-auto [&:has([data-reply-expired])_[data-reply-expired]]:xl:border-t-0";

  // Bounded-height column scoped to this route (see CustomerTicketDetail):
  // fixed at the first viewport below xl so the thread scrolls internally
  // and the composer or closed notice stays pinned in view; content-sized
  // up to the same cap at xl so short threads leave no dead void in the
  // card and long threads cap instead of pushing the composer below the
  // fold. The :has treatments are the desktop session-expired state: when
  // the composer swaps to its expired surface, the thread is replaced by
  // the centred state block and the head and rail lose their Change and
  // Close controls, reading as the frame's read-only rail. Below xl the
  // phone frame keeps its thread and summary strip, so nothing applies.
  // Guided steps use natural page flow with flex order so the guide leads
  // visually while the DOM keeps the ticket h1 before the guide h2.
  return (
    <div
      className={`${
        hasGuide
          ? "flex min-h-0 flex-col md:py-8"
          : "flex h-[calc(100svh-3.5rem)] min-h-0 flex-col xl:h-auto xl:max-h-[calc(100svh-3.5rem)]"
      } ${expiredDesktopClasses}`}
    >
      <div className={hasGuide ? "order-2 flex-none" : "contents"}>
        <StaffTicketHead
          ticket={detail}
          backHref={backHref}
          changeStatusAction={
            detail.status === "closed" ? undefined : (
              <StaffChangeStatusTrigger />
            )
          }
          detailsAction={
            <TicketDetailsAction
              ticket={detail}
              assignment={assignment}
              attachments={ticketAttachments}
            />
          }
        />
      </div>

      {hasGuide && guideTourFreeHref ? (
        <div className="order-1 shrink-0 px-4 pt-2 pb-3 md:px-8 md:pt-0 md:pb-4">
          <Step2Guide tourFreeHref={guideTourFreeHref} />
        </div>
      ) : null}

      <div className={hasGuide ? "order-3 flex-none" : "contents"}>
        <TicketSummary ticket={detail} />
      </div>

      <div className={hasGuide ? "order-4 flex-none" : "contents"}>
        <StatusActionLive
          status={detail.status}
          orgSlug={organizationSlug}
          ticketId={detail.id}
          version={detail.version}
          reviewHref={reviewHref}
        />
      </div>

      <div
        className={
          hasGuide
            ? "order-5 flex flex-col px-0 md:px-8 md:pb-8"
            : "flex min-h-0 flex-1 flex-col px-0 md:px-8 md:pb-8"
        }
      >
        <div
          className={
            hasGuide
              ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]"
              : "grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_280px]"
          }
        >
          <section
            aria-label={t("conversation")}
            className={
              hasGuide
                ? "flex flex-col md:rounded-xl md:border md:border-border md:bg-card [&_[data-staff-thread]]:flex-none [&_[data-staff-thread]]:overflow-visible"
                : "flex min-h-0 flex-1 flex-col md:overflow-hidden md:rounded-xl md:border md:border-border md:bg-card"
            }
          >
            <div className="hidden shrink-0 items-center border-b border-border px-6 py-2 xl:flex">
              <h2 className="text-base leading-6 font-semibold text-foreground">
                {t("conversation")}
              </h2>
            </div>

            <StaffThread
              orgSlug={organizationSlug}
              ticketId={detail.id}
              messages={messages}
              events={events}
              hasMore={hasMore}
              nextCursor={nextCursor}
            />

            <StaffClosedNoticeLive
              closed={detail.status === "closed"}
              orgSlug={organizationSlug}
              ticketId={detail.id}
              viewerId={viewerId}
              version={detail.version}
              reviewHref={reviewHref}
            >
              <ReplyComposerLive
                orgSlug={organizationSlug}
                ticketId={detail.id}
                viewerId={viewerId}
                version={detail.version}
                reviewHref={reviewHref}
                initialIdempotencyKeys={initialIdempotencyKeys}
                attachmentsOff={uploadsOff}
                attachmentsOffLabel={uploadsOffLabel}
              />
            </StaffClosedNoticeLive>
          </section>

          <TicketRail
            ticket={detail}
            assignment={assignment}
            attachments={ticketAttachments}
          />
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
  const ticketNumber = parseTicketNumberParam(rawTicketNumber);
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
  // race the mount-time key generation. Staff get one key per visibility, so a
  // replayed public reply can never answer an internal note. The draft lives in
  // React state, so a pre-hydration (no-JS) POST sends an empty body and is not
  // supported.
  const replyIdempotencyKeys = {
    public: crypto.randomUUID(),
    internal: crypto.randomUUID(),
  };

  const from = typeof query.from === "string" ? query.from : undefined;
  const retryQuery = from ? `?from=${encodeURIComponent(from)}` : "";
  const retryHref = `/o/${organization.slug}/tickets/${ticketNumber}${retryQuery}`;
  const [demo, demoT] = await Promise.all([
    getDemoRequestContext(),
    getTranslations("Demo"),
  ]);
  const uploadsOff = isDemoEnabled() && !isDemoUploadsEnabled();
  const uploadsOffLabel = demoT("uploads.off");
  const activeDemo =
    demo.status === "active" &&
    demo.assignment.organizationSlug === organization.slug
      ? demo.assignment
      : null;
  const tourFree = query.tour === "free";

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

    let page: ThreadPage<PublicMessage>;
    let events: TicketHistoryEvent[];
    try {
      [page, events] = await Promise.all([
        listPublicMessages(claims, organization.id, detail.id),
        listTicketEvents(claims, organization.id, detail.id),
      ]);
    } catch {
      return <RequestDetailFailure retryHref={customerRetryHref} />;
    }

    const showGuide =
      activeDemo !== null &&
      claims.sub === activeDemo.personaUserIds.customer &&
      detail.number === DEMO_MISSION_TICKET.number &&
      !tourFree;
    const guideStep = showGuide ? deriveCustomerGuideStep(page.messages) : null;
    const guideTourFreeHref = activeDemo
      ? `/o/${activeDemo.organizationSlug}/tickets/${detail.number}?tour=free`
      : null;

    return (
      <CustomerTicketDetail
        organizationSlug={organization.slug}
        organizationName={organization.name}
        detail={detail}
        messages={page.messages}
        events={events}
        hasMore={page.hasMore}
        nextCursor={page.nextCursor}
        initialIdempotencyKey={replyIdempotencyKeys.public}
        reviewHref={customerRetryHref}
        viewerId={claims.sub}
        uploadsOff={uploadsOff}
        uploadsOffLabel={uploadsOffLabel}
        guideStep={guideStep}
        guideTourFreeHref={guideTourFreeHref}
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

  let page: ThreadPage<ThreadMessage>;
  let events: TicketHistoryEvent[];
  try {
    [page, events] = await Promise.all([
      listThreadMessages(claims, organization.id, detail.id),
      listTicketEvents(claims, organization.id, detail.id),
    ]);
  } catch {
    return <StaffTicketFailure retryHref={retryHref} />;
  }
  const messages = page.messages;

  // A failed staff list must not break the page or mislabel the current
  // assignee: the control falls back to the value the ticket already has.
  let assignableStaff: AssigneeOption[] = [];
  let staffListFailed = false;
  try {
    assignableStaff = await listAssignableStaff(claims, organization.id);
  } catch {
    staffListFailed = true;
  }

  const showGuide =
    activeDemo !== null &&
    claims.sub === activeDemo.personaUserIds.agent &&
    detail.number === DEMO_MISSION_TICKET.number &&
    !tourFree;
  const guideStep = showGuide ? deriveStaffGuideStep(messages, events) : null;
  const guideTourFreeHref = activeDemo
    ? `/o/${activeDemo.organizationSlug}/tickets/${detail.number}?tour=free`
    : null;

  return (
    <StaffTicketDetailView
      organizationSlug={organization.slug}
      detail={detail}
      messages={messages}
      events={events}
      hasMore={page.hasMore}
      nextCursor={page.nextCursor}
      backHref={queueBackHref(organization.slug, from)}
      initialIdempotencyKeys={replyIdempotencyKeys}
      reviewHref={retryHref}
      viewerId={claims.sub}
      uploadsOff={uploadsOff}
      uploadsOffLabel={uploadsOffLabel}
      guideStep={guideStep}
      guideTourFreeHref={guideTourFreeHref}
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
