import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDown,
  ArrowUp,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  Clock3,
  Minus,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";

import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Priority,
  type TicketStatus,
} from "@/app/design-system/_data/content";

export const CAP = "text-[13px] leading-5 text-muted-foreground";
export const BODY = "text-base leading-[1.65] text-foreground";
export const H = "text-[22px] leading-[30px] font-semibold text-foreground";
export const PANEL = "rounded-xl border border-border bg-card";
export const GLYPH = "size-3.5 shrink-0 text-muted-foreground";
export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring";

const STATUS_ICONS: Record<TicketStatus, LucideIcon> = {
  open: CircleDot,
  in_progress: CircleDashed,
  waiting_for_customer: Clock3,
  resolved: CircleCheck,
  closed: CircleSlash,
};

const STATUS_DOTS: Record<TicketStatus, string> = {
  open: "bg-status-open",
  in_progress: "bg-status-in-progress",
  waiting_for_customer:
    "border-[1.5px] border-status-waiting-for-customer bg-transparent",
  resolved: "border-[1.5px] border-status-resolved bg-transparent",
  closed: "border-[1.5px] border-status-closed bg-transparent",
};

const PRIORITY_ICONS: Record<Priority, LucideIcon> = {
  low: ArrowDown,
  normal: Minus,
  high: ArrowUp,
  urgent: TriangleAlert,
};

const PRIORITY_TEXT: Record<Priority, string> = {
  low: "text-priority-low",
  normal: "text-priority-normal",
  high: "text-priority-high",
  urgent: "text-priority-urgent",
};

/** Customer-facing status: never expose the internal waiting vocabulary. */
const CUSTOMER_STATUS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Awaiting your reply",
  resolved: "Resolved",
  closed: "Closed",
};

export function Subhead({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-base leading-[1.5] font-semibold text-foreground">
        {children}
      </h3>
      {note ? (
        <p className="text-[13px] leading-5 text-muted-foreground">{note}</p>
      ) : null}
    </div>
  );
}

export function StatusBadge({
  status,
  customer = false,
}: {
  status: TicketStatus;
  customer?: boolean;
}) {
  const Icon = STATUS_ICONS[status];

  return (
    <Badge variant={customer ? "outline" : "secondary"} className="gap-1.5">
      <span
        aria-hidden="true"
        className={cn(
          "inline-block size-1.5 shrink-0 rounded-full",
          STATUS_DOTS[status],
        )}
      />
      <Icon aria-hidden="true" strokeWidth={1.5} className={GLYPH} />
      <span>{customer ? CUSTOMER_STATUS[status] : STATUS_LABELS[status]}</span>
    </Badge>
  );
}

export function PriorityIndicator({ priority }: { priority: Priority }) {
  const Icon = PRIORITY_ICONS[priority];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] leading-5",
        PRIORITY_TEXT[priority],
      )}
    >
      {priority === "urgent" ? (
        <span
          aria-hidden="true"
          className="inline-block size-1.5 shrink-0 rounded-full bg-priority-urgent"
        />
      ) : null}
      <Icon
        aria-hidden="true"
        strokeWidth={1.5}
        className="size-3.5 shrink-0"
      />
      <span>{PRIORITY_LABELS[priority]}</span>
    </span>
  );
}
