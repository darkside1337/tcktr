import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { createElement, type ComponentType, type SVGProps } from "react";
import type { MessageKey } from "@/lib/i18n/message-key";
import type { TicketPriority, TicketStatus } from "@/features/tickets/schemas";

// The staff queue's one vocabulary for status and priority: the row renders
// it and both toolbars build their filter options from it. The customer's
// status words live in request-status.ts instead.
export const QUEUE_STATUS: Record<
  TicketStatus,
  { label: string; className: string }
> = {
  open: { label: "Open", className: "text-status-open" },
  in_progress: { label: "In progress", className: "text-status-in-progress" },
  waiting_for_customer: {
    label: "Waiting for customer",
    className: "text-status-waiting-for-customer",
  },
  resolved: { label: "Resolved", className: "text-status-resolved" },
  closed: { label: "Closed", className: "text-status-closed" },
};

// Staff UI reads the Tickets.queueStatus / Tickets.queuePriority namespaces,
// keyed by the TicketStatus / TicketPriority values. The English maps above
// stay for the components the slice-11 sweep still owns; the audit event
// lines resolve these key maps instead of the English labels.

// A priority glyph is any component accepting SVG props, so the Lucide
// chevrons/dash and the custom filled urgent circle share one render shape:
// callers pass only `aria-hidden` and `className` (sized by the caller).
export type PriorityIconProps = SVGProps<SVGSVGElement>;
export type PriorityIcon = ComponentType<PriorityIconProps>;

// Urgent is a filled circle in the priority colour (inherited `currentColor`
// from the caller's `text-priority-urgent`), not an outlined triangle. This
// module is `.ts`, so the glyph is built without JSX.
function UrgentPriorityGlyph(props: PriorityIconProps) {
  return createElement(
    "svg",
    {
      ...props,
      viewBox: "0 0 16 16",
      width: 16,
      height: 16,
      fill: "currentColor",
      stroke: "none",
      "aria-hidden": props["aria-hidden"] ?? true,
      "data-priority-glyph": "urgent-filled-circle",
    },
    createElement("circle", { cx: 8, cy: 8, r: 5 }),
  );
}

export const QUEUE_STATUS_KEYS: Record<TicketStatus, MessageKey> = {
  open: "Tickets.queueStatus.open",
  in_progress: "Tickets.queueStatus.in_progress",
  waiting_for_customer: "Tickets.queueStatus.waiting_for_customer",
  resolved: "Tickets.queueStatus.resolved",
  closed: "Tickets.queueStatus.closed",
};

export const QUEUE_PRIORITY_KEYS: Record<TicketPriority, MessageKey> = {
  low: "Tickets.queuePriority.low",
  normal: "Tickets.queuePriority.normal",
  high: "Tickets.queuePriority.high",
  urgent: "Tickets.queuePriority.urgent",
};

export const QUEUE_PRIORITY: Record<
  TicketPriority,
  { label: string; icon: PriorityIcon; className: string }
> = {
  low: {
    label: "Low",
    icon: ArrowDown,
    className: "text-priority-low",
  },
  normal: {
    label: "Normal",
    icon: Minus,
    className: "text-priority-normal",
  },
  high: {
    label: "High",
    icon: ArrowUp,
    className: "text-priority-high",
  },
  urgent: {
    label: "Urgent",
    icon: UrgentPriorityGlyph,
    className: "text-priority-urgent",
  },
};
