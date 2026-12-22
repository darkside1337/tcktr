import { useTranslations } from "next-intl";
import { cn } from "cn";
import { badgeVariants } from "@/components/ui/badge";
import type { TicketStatus } from "@/features/tickets/schemas";
import { REQUEST_STATUS_KEYS } from "./request-status";
import { TICKET_STATUS_CLASSES } from "./status-style";

// The customer-facing status dot+word pill. One owner for the vocabulary,
// colour and shape so the request row and the request head cannot drift
// apart. The label itself is the accessible text; the 6px dot carries the
// status colour and there is no border or fill.
export function RequestStatusBadge({
  status,
  className,
}: {
  status: TicketStatus;
  className?: string;
}) {
  const t = useTranslations();

  return (
    <span
      data-request-status-badge
      className={cn(
        badgeVariants({ variant: "status" }),
        className,
        TICKET_STATUS_CLASSES[status],
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-current"
      />
      {t(REQUEST_STATUS_KEYS[status])}
    </span>
  );
}
