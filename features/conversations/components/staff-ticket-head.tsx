import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "cn";
import { badgeVariants } from "@/components/ui/badge";
import { TICKET_STATUS_CLASSES } from "@/features/tickets/components/status-style";
import type { StaffTicketDetail } from "@/features/tickets/queries";
import { BIDI_ISOLATE, LtrIsolate } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
import { BackToQueue } from "./back-to-queue";

// P-10's compact staff head: the key line carries the back link, the ticket
// key and the top-right actions, and the subject shares its line with the
// staff status dot+word pill. The priority lives in the summary band and the
// rail, not in a meta row, and the head carries no Opened/Updated timestamps.
//
// `changeStatusAction` is the secondary "Change status" trigger slot at the
// top right on the wide layout. The controls wave supplies it as a client
// trigger (see the wave notes); below xl the head's `detailsAction` (the
// Ticket details sheet entry) is the top-right action instead.
export function StaffTicketHead({
  ticket,
  backHref,
  detailsAction,
  changeStatusAction,
}: {
  ticket: StaffTicketDetail;
  backHref?: string;
  detailsAction?: ReactNode;
  changeStatusAction?: ReactNode;
}) {
  const t = useTranslations("Tickets.queueStatus");
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const statusClassName = TICKET_STATUS_CLASSES[ticket.status];
  const ticketKey = `TCK-${ticket.number}`;

  return (
    <header className="mb-0 flex flex-none flex-col px-4 pt-2 pb-3 md:mb-5 md:px-8 md:pt-8 md:pb-0 xl:mb-6">
      <div className="flex min-h-11 items-center gap-2 xl:min-h-0">
        {backHref ? (
          <>
            <BackToQueue href={backHref} />
            <span aria-hidden="true" className="h-3 w-px shrink-0 bg-border" />
          </>
        ) : null}
        <span className="text-[13px] leading-5 font-variant-numeric tabular-nums text-muted-foreground">
          {rtl ? <LtrIsolate>{ticketKey}</LtrIsolate> : ticketKey}
        </span>
        {changeStatusAction || detailsAction ? (
          <div className="ms-auto flex shrink-0 items-center gap-2">
            {changeStatusAction ? (
              <div className="hidden shrink-0 xl:block">
                {changeStatusAction}
              </div>
            ) : null}
            {detailsAction ? (
              <div className="flex shrink-0 xl:hidden">{detailsAction}</div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="mt-1 flex min-w-0 items-center gap-4 xl:mt-2 xl:min-h-9">
        <h1
          dir={rtl ? "auto" : undefined}
          className={cn(
            "line-clamp-2 min-w-0 text-[22px] leading-[30px] font-semibold text-balance text-foreground md:line-clamp-1 xl:line-clamp-none",
            BIDI_ISOLATE,
          )}
        >
          {ticket.subject}
        </h1>
        <span
          className={cn(
            badgeVariants({ variant: "status" }),
            "hidden shrink-0 xl:inline-flex",
            statusClassName,
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {t(ticket.status)}
        </span>
      </div>
    </header>
  );
}
