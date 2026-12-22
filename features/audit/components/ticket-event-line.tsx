import { useLocale, useTranslations } from "next-intl";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  actorNeedsIsolation,
  describeTicketEvent,
  isCustomerVisibleTicketEvent,
  ticketEventActorLabel,
  type TicketEventViewer,
  type TicketHistoryEvent,
} from "@/features/audit/domain";
import { BIDI_ISOLATE } from "@/lib/i18n/bidi";

// One ticket-history event in the thread: a direct list child with no avatar
// lane, never a bubble or card. For a customer the line refuses anything
// outside the allowlist even though the query already filters it.
export function TicketEventLine({
  event,
  viewer,
}: {
  event: TicketHistoryEvent;
  viewer: TicketEventViewer;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);

  if (viewer === "customer" && !isCustomerVisibleTicketEvent(event.eventType)) {
    return null;
  }

  const actor = ticketEventActorLabel(event, t);
  const description = describeTicketEvent(event, viewer, t, rtl);
  const time = formatRelativeTimeLabel(
    event.createdAt,
    t("Common.relativeTime.justNow"),
    locale,
  );

  return (
    <li
      data-history-event={event.eventType}
      tabIndex={-1}
      className="outline-none"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] leading-5 text-muted-foreground">
        <span
          dir={actorNeedsIsolation(event.actor, rtl) ? "auto" : undefined}
          className={`font-medium text-foreground ${BIDI_ISOLATE}`}
        >
          {actor}
        </span>
        <span>{description}</span>
        <time
          dateTime={event.createdAt}
          className="ms-auto tabular-nums text-muted-foreground"
        >
          {time}
        </time>
      </div>
    </li>
  );
}
