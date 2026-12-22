import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "cn";
import { BIDI_ISOLATE, LtrIsolate } from "@/lib/i18n/bidi";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";
import type { QueueTicket } from "@/features/tickets/queries";
import { RequestStatusBadge } from "./request-status-badge";

type RequestRowProps = {
  ticket: QueueTicket;
  href: string;
  className?: string;
};

// The customer's whole row is one anchor. Never add a nested link or an
// aria-disabled pseudo-control: opening a request is P-11 and lives here.
export function RequestRow({ ticket, href, className }: RequestRowProps) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const ticketKey = `TCK-${ticket.number}`;
  const updated = formatRelativeTimeLabel(
    ticket.updatedAt,
    t("Common.relativeTime.justNow"),
    locale,
  );

  return (
    <li data-request-row className="border-b border-border bg-card">
      <Link
        href={href}
        className={cn(
          "grid min-h-[72px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-4 py-2 text-[13px] leading-5 text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:min-h-14 md:grid-cols-[92px_minmax(0,1fr)_140px_128px_16px] md:gap-4 md:py-0",
          className,
        )}
      >
        <span
          dir={rtl ? "auto" : undefined}
          className={`col-span-3 min-w-0 truncate text-base font-medium text-foreground ${BIDI_ISOLATE} md:col-span-1 md:col-start-2 md:row-start-1`}
        >
          {ticket.subject}
        </span>
        <span className="col-start-1 row-start-2 font-variant-numeric tabular-nums whitespace-nowrap md:col-start-1 md:row-start-1">
          {rtl ? <LtrIsolate>{ticketKey}</LtrIsolate> : ticketKey}
        </span>
        <RequestStatusBadge
          status={ticket.status}
          className="col-start-2 row-start-2 justify-self-start md:col-start-3 md:row-start-1"
        />
        <time
          dateTime={ticket.updatedAt}
          className="col-start-3 row-start-2 justify-self-end tabular-nums whitespace-nowrap md:col-start-4 md:row-start-1 md:justify-self-auto md:text-end"
        >
          {updated}
        </time>
        {/* Decoration: the whole row is already one link. */}
        <ChevronRight
          aria-hidden="true"
          className="hidden size-4 text-muted-foreground rtl:rotate-180 md:col-start-5 md:row-start-1 md:block"
        />
      </Link>
    </li>
  );
}
