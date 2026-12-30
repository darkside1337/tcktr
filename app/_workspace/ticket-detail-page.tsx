import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspaceTicketPage } from "@/app/_workspace/guards";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import {
  PreGuide,
  RecoveryPanel,
  Step1Guide,
  Step2Guide,
  Step3Reveal,
  TOUR_REPLY_ANCHOR_ID,
} from "@/features/demo/components/guide-panels";
import {
  applyQueryTourFree,
  type TourSnapshot,
} from "@/features/demo/components/guide-state";
import { TourFocus } from "@/features/demo/components/tour-focus";
import { DEMO_MISSION_TICKET } from "@/features/demo/domain";
import { getDemoTourContext } from "@/features/demo/server/tour-snapshot";
import { isolateLtrOnRtl } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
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
  mode: WorkspaceMode;
  params: Promise<{ orgSlug: string; ticketNumber: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type TicketRecoveryReason =
  "ticket_missing" | "ticket_closed" | "composer_unavailable";

function ticketRecoveryReason(
  snapshot: TourSnapshot | null,
): TicketRecoveryReason | null {
  if (snapshot?.state !== "OFF_SCRIPT") return null;
  if (
    snapshot.offScript === "ticket_missing" ||
    snapshot.offScript === "ticket_closed" ||
    snapshot.offScript === "composer_unavailable"
  ) {
    return snapshot.offScript;
  }
  return null;
}

function guideOwnsPrimary(snapshot: TourSnapshot | null): boolean {
  if (!snapshot || snapshot.state !== "GUIDE") return false;
  if (snapshot.persona === "customer") {
    return snapshot.step === "step1" || snapshot.step === "step3";
  }
  if (snapshot.persona === "agent" && snapshot.step === "step2") {
    if (snapshot.blockedByMaya) return true;
    const { checklist } = snapshot;
    return (
      checklist?.assignedSelf === true &&
      checklist.repliedPublicly === true &&
      checklist.addedInternalNote === true
    );
  }
  return false;
}

function withTourFocus(
  guide: ReactNode,
  targetId: string,
  focus: boolean,
): ReactNode {
  if (!guide) return null;
  return (
    <>
      {focus ? <TourFocus targetId={targetId} /> : null}
      {guide}
    </>
  );
}

function TicketMissingRecovery({
  ticketNumber,
  rtl,
}: {
  ticketNumber: number;
  rtl: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 md:p-8">
      <PageHeader title={isolateLtrOnRtl(`TCK-${ticketNumber}`, rtl)} />
      <RecoveryPanel reason="ticket_missing" />
    </div>
  );
}

function queueBackHref(
  organizationSlug: string,
  from: string | undefined,
  mode: WorkspaceMode,
): string {
  const queueHref = workspacePath(mode, organizationSlug, "/tickets");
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
  guidePanel,
  recoveryPanel,
  sendVariant,
  mode,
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
  guidePanel: ReactNode;
  recoveryPanel: ReactNode;
  sendVariant: "default" | "secondary";
  mode: WorkspaceMode;
}) {
  const t = useTranslations("Tickets.detail");
  const hasGuide = guidePanel !== null || recoveryPanel !== null;
  // Bounded-height column, scoped to this route so the shared shell keeps
  // its page scroll for every other screen. Both shells use a fixed
  // h-14 (3.5rem) header, so the column is exactly the first viewport:
  // on phones it is fixed and the thread is the scroller with the footer
  // pinned; from md up it is content-sized up to the same cap, so short
  // threads keep the composer in flow under the last message and long
  // threads cap with the thread scrolling internally instead of the
  // footer painting over the last entry. Guided steps use natural page flow
  // after the ticket h1 so the guide, thread and composer all stay readable
  // in both DOM and visual order.
  return (
    <div
      className={
        hasGuide
          ? "flex min-h-0 flex-col md:py-8"
          : "flex h-[calc(100svh-3.5rem)] min-h-0 flex-col md:h-auto md:max-h-[calc(100svh-3.5rem)] md:py-8"
      }
    >
      <div className={hasGuide ? "flex-none" : "contents"}>
        <TicketHead
          ticket={detail}
          back={
            <BackToRequests organizationSlug={organizationSlug} mode={mode} />
          }
        />
      </div>

      {hasGuide ? (
        <div className="shrink-0 px-4 pt-2 pb-3 md:px-0 md:pt-3 md:pb-4">
          {guidePanel}
          {recoveryPanel}
        </div>
      ) : null}

      <section
        aria-label={t("conversation")}
        className={
          hasGuide
            ? "flex flex-col px-4 pt-2 md:px-0 md:pt-3 [&>div]:flex-none [&_[data-customer-thread]]:flex-none [&_[data-customer-thread]]:overflow-visible"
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

      <div id={TOUR_REPLY_ANCHOR_ID} className="shrink-0 bg-background pt-3">
        {detail.status === "closed" ? (
          <div className="px-4 pb-4 md:px-0 md:pb-0">
            <ClearTicketDrafts
              viewerId={viewerId}
              orgSlug={organizationSlug}
              ticketId={detail.id}
            />
            <RequestClosedNotice
              organizationName={organizationName}
              newRequestHref={workspacePath(
                mode,
                organizationSlug,
                "/tickets/new",
              )}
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
              sendVariant={sendVariant}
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
  guidePanel,
  recoveryPanel,
  sendVariant,
  mode,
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
  guidePanel: ReactNode;
  recoveryPanel: ReactNode;
  sendVariant: "default" | "secondary";
  mode: WorkspaceMode;
}) {
  // The rail and sheet Attachments sections list available attachments from
  // the loaded thread pages in thread order; older pages add their attachments
  // to the stream but not to this server-rendered rail. Staff-only surface:
  // internal-note files are included here and never reach the customer page,
  // which receives only its public messages. Ticket history is the thread's
  // merged event lines, not a rail section.
  const ticketAttachments = messages.flatMap((message) => message.attachments);
  const t = useTranslations("Tickets.staffDetail");
  const hasGuide = guidePanel !== null || recoveryPanel !== null;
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
  // Guided steps use natural page flow after the ticket h1 so the guide
  // leads visually and in DOM order.
  return (
    <div
      className={`${
        hasGuide
          ? "flex min-h-0 flex-col md:py-8"
          : "flex h-[calc(100svh-3.5rem)] min-h-0 flex-col xl:h-auto xl:max-h-[calc(100svh-3.5rem)]"
      } ${expiredDesktopClasses}`}
    >
      <div className={hasGuide ? "flex-none" : "contents"}>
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

      {hasGuide ? (
        <div className="shrink-0 px-4 pt-2 pb-3 md:px-8 md:pt-3 md:pb-4">
          {guidePanel}
          {recoveryPanel}
        </div>
      ) : null}

      <div className={hasGuide ? "flex-none" : "contents"}>
        <TicketSummary ticket={detail} />
      </div>

      <div className={hasGuide ? "flex-none" : "contents"}>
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
            ? "flex flex-col px-0 md:px-8 md:pb-8"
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
                sendVariant={sendVariant}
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

export async function WorkspaceTicketDetailPage({
  mode,
  params,
  searchParams,
}: TicketDetailPageProps) {
  const { orgSlug, ticketNumber: rawTicketNumber } = await params;
  const ticketNumber = parseTicketNumberParam(rawTicketNumber);
  if (ticketNumber === null) {
    notFound();
  }

  const query = await searchParams;
  const { claims, organization, role } = await requireWorkspaceTicketPage(
    mode,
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
  const retryHref = `${workspacePath(
    mode,
    organization.slug,
    `/tickets/${ticketNumber}`,
  )}${retryQuery}`;
  const [tour, demoT, intlLocale] = await Promise.all([
    mode === "demo" ? getDemoTourContext(orgSlug) : Promise.resolve(null),
    getTranslations("Demo"),
    getLocale(),
  ]);
  const rtl = isRtlLocale(intlLocale);
  const uploadsOff = mode === "demo";
  const uploadsOffLabel = demoT("uploads.off");
  const tourSnapshot = tour?.snapshot ?? null;
  const snapshot =
    tourSnapshot && query.tour === "free"
      ? applyQueryTourFree(tourSnapshot)
      : tourSnapshot;
  const recoveryReason = ticketRecoveryReason(snapshot);
  const focusOnGuide = query.tour === "continue";
  const sendVariant = guideOwnsPrimary(snapshot) ? "secondary" : "default";

  if (role === "customer") {
    const customerRetryHref = workspacePath(
      mode,
      organization.slug,
      `/tickets/${ticketNumber}`,
    );
    let detail: TicketDetail | null;
    try {
      detail = await getTicketDetail(claims, organization.id, ticketNumber);
    } catch {
      return <RequestDetailFailure retryHref={customerRetryHref} />;
    }

    // Another customer's, another organisation's or an unknown number resolves
    // to the same P-21 as a non-member.
    if (!detail) {
      if (
        recoveryReason === "ticket_missing" &&
        snapshot?.persona === "customer" &&
        ticketNumber === DEMO_MISSION_TICKET.number
      ) {
        return <TicketMissingRecovery ticketNumber={ticketNumber} rtl={rtl} />;
      }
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

    let customerGuide: ReactNode = null;
    if (
      snapshot &&
      snapshot.state === "GUIDE" &&
      snapshot.persona === "customer"
    ) {
      if (snapshot.step === "pre") {
        customerGuide = <PreGuide />;
      } else if (snapshot.step === "step1") {
        customerGuide = <Step1Guide />;
      } else if (snapshot.step === "step3") {
        customerGuide = <Step3Reveal />;
      }
    }
    const guidePanel = withTourFocus(
      customerGuide,
      snapshot?.step === "step3" ? "tk-reveal-title" : "tk-tour-title",
      focusOnGuide,
    );
    const recoveryPanel = recoveryReason ? (
      <RecoveryPanel reason={recoveryReason} />
    ) : null;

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
        guidePanel={guidePanel}
        recoveryPanel={recoveryPanel}
        sendVariant={sendVariant}
        mode={mode}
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
    if (
      recoveryReason === "ticket_missing" &&
      snapshot?.persona === "agent" &&
      ticketNumber === DEMO_MISSION_TICKET.number
    ) {
      return <TicketMissingRecovery ticketNumber={ticketNumber} rtl={rtl} />;
    }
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

  let staffGuide: ReactNode = null;
  if (
    snapshot &&
    snapshot.state === "GUIDE" &&
    snapshot.step === "step2" &&
    snapshot.persona === "agent"
  ) {
    staffGuide = (
      <Step2Guide
        checklist={
          snapshot.checklist ?? {
            assignedSelf: null,
            repliedPublicly: null,
            addedInternalNote: null,
          }
        }
        blockedByMaya={snapshot.blockedByMaya}
      />
    );
  }
  const guidePanel = withTourFocus(staffGuide, "tk-tour-title", focusOnGuide);
  const recoveryPanel = recoveryReason ? (
    <RecoveryPanel reason={recoveryReason} />
  ) : null;

  return (
    <StaffTicketDetailView
      organizationSlug={organization.slug}
      detail={detail}
      messages={messages}
      events={events}
      hasMore={page.hasMore}
      nextCursor={page.nextCursor}
      backHref={queueBackHref(organization.slug, from, mode)}
      initialIdempotencyKeys={replyIdempotencyKeys}
      reviewHref={retryHref}
      viewerId={claims.sub}
      uploadsOff={uploadsOff}
      uploadsOffLabel={uploadsOffLabel}
      guidePanel={guidePanel}
      recoveryPanel={recoveryPanel}
      sendVariant={sendVariant}
      mode={mode}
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
