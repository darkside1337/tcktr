import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TicketDetail } from "@/features/tickets/queries";
import { LtrIsolate } from "@/lib/i18n/bidi";
import { formatUtcDayMonth } from "@/lib/i18n/format";
import { directionForIntlLocale } from "@/lib/i18n/locale";
import { RequestStatusBadge } from "./request-status-badge";

// The customer's request head band: the back link, the key inline with the
// customer-facing status dot+word pill, the subject as the h1 and a single
// Requested date line. The band owns the hairline below it; no assignee,
// priority or staff metadata reaches it.
export function TicketHead({
  ticket,
  back,
}: {
  ticket: TicketDetail;
  back?: ReactNode;
}) {
  const t = useTranslations("Tickets.detail");
  const locale = useLocale();
  const rtl = directionForIntlLocale(locale) === "rtl";
  const ticketKey = `TCK-${ticket.number}`;

  return (
    <header className="flex flex-none flex-col px-4 pt-2 pb-4 md:border-b md:border-border md:px-0 md:pt-0">
      {back ? (
        <div className="flex min-h-11 items-center md:min-h-0">{back}</div>
      ) : null}
      <div className="mt-1 flex items-center gap-4 md:mt-2">
        <span className="text-[13px] leading-5 font-variant-numeric tabular-nums text-muted-foreground">
          {rtl ? <LtrIsolate>{ticketKey}</LtrIsolate> : ticketKey}
        </span>
        <RequestStatusBadge status={ticket.status} />
      </div>
      <h1
        dir={rtl ? "auto" : undefined}
        className="mt-2 text-[22px] leading-[30px] font-semibold text-balance text-foreground md:mt-1 [unicode-bidi:isolate]"
      >
        {ticket.subject}
      </h1>
      <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
        <span className="whitespace-nowrap">
          {t("requested")}{" "}
          <time dateTime={ticket.createdAt} className="tabular-nums">
            {formatUtcDayMonth(ticket.createdAt, locale)}
          </time>
        </span>
      </p>
    </header>
  );
}
