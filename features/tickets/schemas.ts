import { z } from "zod";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import { ATTACHMENT_MAX_FILES_PER_MESSAGE } from "@/features/attachments/schemas";
import { validationCode } from "./messages";

// Browser-safe: no server-only, database or Node imports. The queue page and
// its tests share these parsers, and the URL is the only place filter state
// lives (PORTING §6).

export const TICKET_STATUSES = [
  "open",
  "in_progress",
  "waiting_for_customer",
  "resolved",
  "closed",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const QUEUE_PAGE_SIZE = 10;

const SEARCH_MAX_LENGTH = 200;
const PAGE_MAX = 100_000;

// Mirrors the integer column public.tickets.number. A value outside int4 can
// never match a row, and Postgres rejects the comparison instead of returning
// none, so the detail URL and the queue search both bound through here.
export const TICKET_NUMBER_MAX = 2_147_483_647;

function boundedTicketNumber(digits: string): number | null {
  if (!/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) && value >= 1 && value <= TICKET_NUMBER_MAX
    ? value
    : null;
}

export function parseTicketNumberParam(value: string): number | null {
  return boundedTicketNumber(value);
}

export function parseTicketNumberSearch(q: string): number | null {
  const digits = /^tck-(\d+)$/i.exec(q)?.[1] ?? /^(\d+)$/.exec(q)?.[1];
  return digits === undefined ? null : boundedTicketNumber(digits);
}

// Every field is independent: an invalid status never discards a valid search
// term or page number. `catch` is the fallback, so the page never throws on a
// hand-edited URL.
export const queueSearchParamsSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).optional().catch(undefined),
  status: z.enum(TICKET_STATUSES).optional().catch(undefined),
  priority: z.enum(TICKET_PRIORITIES).optional().catch(undefined),
  assignee: z
    .union([z.literal("unassigned"), z.uuid()])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(PAGE_MAX).catch(1),
});

export type QueueSearchParams = z.infer<typeof queueSearchParamsSchema>;

export type QueueFilters = {
  q: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assignee?: string;
  page: number;
};

export function parseQueueSearchParams(
  input: Record<string, string | string[] | undefined> | undefined,
): QueueFilters {
  const parsed = queueSearchParamsSchema.parse(input ?? {});

  return {
    q: parsed.q ?? "",
    status: parsed.status,
    priority: parsed.priority,
    assignee: parsed.assignee,
    page: parsed.page,
  };
}

export function hasActiveFilters(filters: QueueFilters): boolean {
  return Boolean(
    filters.q || filters.status || filters.priority || filters.assignee,
  );
}

// P-09 has no priority or assignee vocabulary. It shares the status enum and
// page size with the staff queue so both lists read the same rows.
export const requestSearchParamsSchema = queueSearchParamsSchema.pick({
  q: true,
  status: true,
  page: true,
});

export type RequestFilters = {
  q: string;
  status?: TicketStatus;
  page: number;
};

export function parseRequestSearchParams(
  input: Record<string, string | string[] | undefined> | undefined,
): RequestFilters {
  const parsed = requestSearchParamsSchema.parse(input ?? {});

  return {
    q: parsed.q ?? "",
    status: parsed.status,
    page: parsed.page,
  };
}

// One canonical address for a filter set: page 1 is the bare URL, and the key
// order is stable so a redirect and a link cannot disagree.
export function buildQueueHref(
  organizationSlug: string,
  filters: QueueFilters,
  mode: WorkspaceMode = "real",
): string {
  const params = new URLSearchParams();

  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.assignee) params.set("assignee", filters.assignee);
  if (filters.page > 1) params.set("page", String(filters.page));

  const query = params.toString();
  return `${workspacePath(mode, organizationSlug, "/tickets")}${query ? `?${query}` : ""}`;
}

export const TICKET_SUBJECT_MAX = 200;
export const TICKET_DESCRIPTION_MAX = 10_000;

export type CreateTicketInput = {
  subject: string;
  description: string;
  idempotencyKey: string;
  attachmentIds?: string[];
};

export type TicketFieldErrors = { subject?: string; description?: string };

// P-12 input. Trimming happens before the length checks and nothing is
// coerced (a non-string never becomes a subject). Issues carry stable codes,
// never English copy; messages.ts resolves them through the catalog.
export const createTicketInputSchema: z.ZodType<CreateTicketInput> = z.object({
  subject: z
    .string()
    .trim()
    .min(1, validationCode("subject_required"))
    .max(TICKET_SUBJECT_MAX, validationCode("subject_too_long")),
  description: z
    .string()
    .trim()
    .min(1, validationCode("description_required"))
    .max(TICKET_DESCRIPTION_MAX, validationCode("description_too_long")),
  idempotencyKey: z.uuid(),
  attachmentIds: z
    .array(z.uuid())
    .max(ATTACHMENT_MAX_FILES_PER_MESSAGE)
    .optional(),
});

export type AssigneeOption = {
  userId: string;
  displayName: string;
  // Display provenance, not eligibility: when true the UI renders localized
  // "Deleted User" copy instead of the stored name. Absent means not deleted.
  isDeleted?: boolean;
};
export const ASSIGNEE_UNASSIGNED = "unassigned";

export type AssignmentInput = {
  assigneeUserId: string; // ASSIGNEE_UNASSIGNED or a user UUID
  version: number;
};

const versionSchema = z.coerce.number().int().min(1);

export const assignmentInputSchema: z.ZodType<AssignmentInput> = z.object({
  assigneeUserId: z.union([z.literal(ASSIGNEE_UNASSIGNED), z.uuid()]),
  version: versionSchema,
});

export type AssignmentNotice = {
  title: string;
  body: string;
  action?: "review-latest" | "sign-in";
};

export type AssignTicketActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: "ineligible" | "conflict" | "unauthenticated" | "failed";
      notice: AssignmentNotice;
    }
  | {
      status: "updated";
      assignee: AssigneeOption | null;
      version: number;
      changed: boolean;
    };

export type StatusUpdateInput = { status: TicketStatus; version: number };
export type PriorityUpdateInput = { priority: TicketPriority; version: number };

export type TicketUpdateInput =
  | ({ field: "status" } & StatusUpdateInput)
  | ({ field: "priority" } & PriorityUpdateInput);

export const statusUpdateInputSchema = z.object({
  status: z.enum(TICKET_STATUSES),
  version: versionSchema,
}) satisfies z.ZodType<StatusUpdateInput>;

export const priorityUpdateInputSchema = z.object({
  priority: z.enum(TICKET_PRIORITIES),
  version: versionSchema,
}) satisfies z.ZodType<PriorityUpdateInput>;

export const ticketUpdateInputSchema: z.ZodType<TicketUpdateInput> =
  z.discriminatedUnion("field", [
    statusUpdateInputSchema.extend({ field: z.literal("status") }),
    priorityUpdateInputSchema.extend({ field: z.literal("priority") }),
  ]);

export type TicketMutationNotice = AssignmentNotice;

export type UpdateTicketActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: "conflict" | "unauthenticated" | "failed";
      notice: TicketMutationNotice;
    }
  | {
      status: "updated";
      field: "status" | "priority";
      ticketStatus: TicketStatus;
      priority: TicketPriority;
      version: number;
      changed: boolean;
    };
