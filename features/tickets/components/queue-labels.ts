import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Minus,
  type LucideIcon,
} from "lucide-react";
import type { TicketPriority, TicketStatus } from "../schemas";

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

export const QUEUE_PRIORITY: Record<
  TicketPriority,
  { label: string; icon: LucideIcon; className: string }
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
    icon: AlertTriangle,
    className: "text-priority-urgent",
  },
};
