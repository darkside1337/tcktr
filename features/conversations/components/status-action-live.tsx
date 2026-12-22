"use client";

import { useTranslations } from "next-intl";
import type { TicketStatus } from "@/features/tickets/schemas";
import { MutationNotice } from "./ticket-mutation-notice";
import { useTicketStatusAction } from "./use-ticket-status-action";

// The same treatment as components/shared/quiet-action.tsx, plus the phone
// block's 44px height on a real submit button.
const QUIET_ACTION =
  "inline-flex min-h-6 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:min-h-11 h-11";

export type StatusActionLiveProps = {
  status: TicketStatus;
  orgSlug: string;
  ticketId: string;
  version: number;
  reviewHref: string;
};

// The phone Close ticket action. The wrapper stays mounted in a full-width
// container in every status; only a resolved ticket shows Close ticket, while
// the notice slot and polite region survive the status flip. On close the
// announcement and closed-notice focus wait for the server prop to flip.
export function StatusActionLive({
  status,
  orgSlug,
  ticketId,
  version,
  reviewHref,
}: StatusActionLiveProps) {
  const t = useTranslations();
  const {
    rootRef,
    formRef,
    notice,
    pending,
    announcement,
    held,
    signInHref,
    handleSubmit,
  } = useTicketStatusAction({
    closed: status === "closed",
    targetStatus: "closed",
    successAnnouncement: t("Conversations.staff.controls.statusChanged", {
      status: t("Tickets.queueStatus.closed"),
    }),
    focusTargetId: "staff-closed-title",
    reviewHref,
    reviewSelector: "[data-status-action-review]",
  });

  return (
    <div
      data-status-action-live
      ref={rootRef}
      className="flex w-full flex-col items-end px-4 md:hidden"
    >
      {status === "resolved" ? (
        <form ref={formRef} onSubmit={handleSubmit}>
          <input type="hidden" name="orgSlug" value={orgSlug} />
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="field" value="status" />
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="status" value="closed" />
          <button
            type="submit"
            disabled={held || undefined}
            aria-busy={pending || undefined}
            className={QUIET_ACTION}
          >
            {t("Conversations.staff.actions.closeTicket")}
          </button>
        </form>
      ) : null}

      <div className={notice ? "mt-2 w-full" : "w-full"}>
        {notice ? (
          <MutationNotice
            notice={notice}
            reviewHref={reviewHref}
            signInHref={signInHref}
            reviewAttribute="data-status-action-review"
          />
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

// The desktop rail's quiet Close ticket beneath the read-only Status fact.
// Same resolved-only SPEC rule and shared hook lifecycle as the phone
// action above (only resolved to closed is a legal staff transition), minus
// the phone wrapper: the rail mounts it in every status (the form renders
// only while resolved), so on close the announcement and closed-notice
// focus wait for the server prop to flip instead of unmounting with the
// form. The review selector is scoped to this component's root.
export function RailCloseTicketAction({
  status,
  orgSlug,
  ticketId,
  version,
  reviewHref,
}: StatusActionLiveProps) {
  const t = useTranslations();
  const {
    rootRef,
    formRef,
    notice,
    pending,
    announcement,
    held,
    signInHref,
    handleSubmit,
  } = useTicketStatusAction({
    closed: status === "closed",
    targetStatus: "closed",
    successAnnouncement: t("Conversations.staff.controls.statusChanged", {
      status: t("Tickets.queueStatus.closed"),
    }),
    focusTargetId: "staff-closed-title",
    reviewHref,
    reviewSelector: "[data-status-action-review]",
  });

  return (
    <div data-rail-close-ticket ref={rootRef}>
      {status === "resolved" ? (
        <form ref={formRef} onSubmit={handleSubmit}>
          <input type="hidden" name="orgSlug" value={orgSlug} />
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="field" value="status" />
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="status" value="closed" />
          <button
            type="submit"
            disabled={held || undefined}
            aria-busy={pending || undefined}
            className={QUIET_ACTION}
          >
            {t("Conversations.staff.actions.closeTicket")}
          </button>
        </form>
      ) : null}

      {notice ? (
        <div className="mt-2 w-full">
          <MutationNotice
            notice={notice}
            reviewHref={reviewHref}
            signInHref={signInHref}
            reviewAttribute="data-status-action-review"
          />
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
