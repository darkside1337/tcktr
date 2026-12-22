"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ClearTicketDrafts } from "@/lib/drafts/clear-ticket-drafts";
import { StaffClosedNotice } from "./staff-closed-notice";
import { MutationNotice } from "./ticket-mutation-notice";
import { useTicketStatusAction } from "./use-ticket-status-action";

export type StaffClosedNoticeLiveProps = {
  closed: boolean;
  orgSlug: string;
  ticketId: string;
  viewerId: string;
  version: number;
  reviewHref: string;
  children: ReactNode;
};

// The staff conversation footer. It stays mounted in the same slot whether the
// ticket is open or closed, so the closed notice, its Reopen action, the
// notice slot and the polite region survive the status flip. On reopen the
// announcement and composer focus wait for the server prop to flip.
export function StaffClosedNoticeLive({
  closed,
  orgSlug,
  ticketId,
  viewerId,
  version,
  reviewHref,
  children,
}: StaffClosedNoticeLiveProps) {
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
    closed,
    targetStatus: "open",
    successAnnouncement: t("Conversations.staff.controls.statusChanged", {
      status: t("Tickets.queueStatus.open"),
    }),
    focusTargetId: "reply-body-public",
    reviewHref,
    reviewSelector: "[data-staff-closed-notice-review]",
  });

  return (
    <div
      data-staff-closed-notice-live
      ref={rootRef}
      className="shrink-0 bg-card"
    >
      {closed ? (
        <>
          <ClearTicketDrafts
            viewerId={viewerId}
            orgSlug={orgSlug}
            ticketId={ticketId}
          />
          <StaffClosedNotice>
            <form ref={formRef} onSubmit={handleSubmit}>
              <input type="hidden" name="orgSlug" value={orgSlug} />
              <input type="hidden" name="ticketId" value={ticketId} />
              <input type="hidden" name="field" value="status" />
              <input type="hidden" name="version" value={version} />
              <input type="hidden" name="status" value="open" />
              <Button
                type="submit"
                disabled={held || undefined}
                aria-busy={pending || undefined}
                className="max-md:w-full [@media(pointer:coarse)]:h-11"
              >
                {t("Conversations.staff.closed.reopen")}
              </Button>
            </form>
          </StaffClosedNotice>
        </>
      ) : (
        children
      )}

      <div
        data-staff-closed-notice-notice
        className={closed && notice ? "bg-card px-4 pb-4 md:px-6" : undefined}
      >
        {notice ? (
          <MutationNotice
            notice={notice}
            reviewHref={reviewHref}
            signInHref={signInHref}
            reviewAttribute="data-staff-closed-notice-review"
          />
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
