import { clsx } from "cn";
import {
  ChevronUp,
  Circle,
  CircleCheck,
  CircleDotDashed,
  CircleSlash,
  Clock,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  STATUSES,
} from "../../_shared/content";
import type { Priority, TicketStatus } from "../../_shared/content";

/* TypeScript fails if a status or priority is added and this map is not. */
const STATUS_ICON: Record<TicketStatus, LucideIcon> = {
  open: Circle,
  in_progress: CircleDotDashed,
  waiting_for_customer: Clock,
  resolved: CircleCheck,
  closed: CircleSlash,
};

const STATUS_WEIGHT: Record<TicketStatus, "active" | "settled"> = {
  open: "active",
  in_progress: "active",
  waiting_for_customer: "active",
  resolved: "settled",
  closed: "settled",
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: TicketStatus;
  label?: string;
  className?: string;
}) {
  const Icon = STATUS_ICON[status];
  const weight = STATUS_WEIGHT[status];

  return (
    <span
      className={clsx(
        "ink:inline-flex ink:h-6 ink:items-center ink:gap-1.5 ink:rounded-tag ink:border ink:bg-paper ink:px-2 ink:text-[0.6875rem] ink:leading-none ink:whitespace-nowrap",
        weight === "active"
          ? "ink:border-control ink:font-semibold ink:text-ink"
          : "ink:border-line ink:font-medium ink:text-muted",
        className,
      )}
    >
      <Icon aria-hidden="true" className="ink:size-3 ink:shrink-0" />
      <span>{label ?? STATUS_LABELS[status]}</span>
    </span>
  );
}

const PRIORITY_CHEVRONS: Record<Priority, number> = {
  low: 1,
  normal: 2,
  high: 3,
  urgent: 3,
};

function ChevronStack({
  count,
  inverse,
}: {
  count: number;
  inverse?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        "ink:flex ink:h-4 ink:w-2.5 ink:flex-col ink:items-center ink:justify-end",
        inverse ? "ink:text-paper" : "ink:text-ink-2",
      )}
    >
      {Array.from({ length: count }).map((_, index) => (
        <ChevronUp
          key={index}
          className={clsx(
            "ink:size-2 ink:shrink-0",
            index > 0 && "ink:-mt-1",
            !inverse && count === 1 && "ink:text-muted",
          )}
        />
      ))}
    </span>
  );
}

export function PriorityIndicator({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  const count = PRIORITY_CHEVRONS[priority];
  const label = PRIORITY_LABELS[priority];

  if (priority === "urgent") {
    return (
      <span
        className={clsx(
          "ink:inline-flex ink:h-6 ink:items-center ink:gap-1 ink:rounded-tag ink:border ink:border-ink ink:bg-ink ink:px-2 ink:text-[0.6875rem] ink:leading-none ink:font-semibold ink:text-paper ink:whitespace-nowrap",
          className,
        )}
      >
        <ChevronStack count={count} inverse />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      className={clsx(
        "ink:inline-flex ink:h-6 ink:items-center ink:gap-1 ink:text-[0.6875rem] ink:leading-none ink:whitespace-nowrap",
        priority === "high" ? "ink:font-semibold" : "ink:font-medium",
        priority === "low" ? "ink:text-muted" : "ink:text-ink-2",
        className,
      )}
    >
      <ChevronStack count={count} />
      <span>{label}</span>
    </span>
  );
}

export function StatusLegend() {
  return (
    <div className="ink:flex ink:flex-wrap ink:gap-2">
      {STATUSES.map((status) => (
        <StatusBadge key={status} status={status} />
      ))}
    </div>
  );
}

export function PriorityLegend() {
  return (
    <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-4">
      {PRIORITIES.map((priority) => (
        <PriorityIndicator key={priority} priority={priority} />
      ))}
    </div>
  );
}
