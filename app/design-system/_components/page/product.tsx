import { cn } from "cn";
import {
  ArrowLeft,
  ArrowRight,
  Clock3,
  ListFilter,
  Lock,
  Search,
  ShieldOff,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
  conversation,
  emptyStates,
  people,
  personById,
  tickets,
  type EmptyStateId,
  type Message,
  type Ticket,
} from "@/app/design-system/_data/content";
import {
  BODY,
  CAP,
  FOCUS_RING,
  GLYPH,
  PANEL,
  PriorityIndicator,
  StatusBadge,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Initials, Section } from "./shared";

const STAFF = people.filter((person) => person.role !== "customer");

const STATUS_FILTER_ITEMS = [
  { value: "any", label: "Status: Any" },
  ...STATUSES.map((status) => ({
    value: status,
    label:
      status === "waiting_for_customer"
        ? "Status: Waiting"
        : `Status: ${STATUS_LABELS[status]}`,
  })),
];

const PRIORITY_FILTER_ITEMS = [
  { value: "any", label: "Priority: Any" },
  ...PRIORITIES.map((priority) => ({
    value: priority,
    label: `Priority: ${PRIORITY_LABELS[priority]}`,
  })),
];

const ASSIGNEE_FILTER_ITEMS = [
  { value: "any", label: "Assignee: Anyone" },
  ...STAFF.map((person) => ({
    value: person.id,
    label: `Assignee: ${person.name}`,
  })),
];

const EMPTY_STATE_IDS: EmptyStateId[] = [
  "nothing-yet",
  "no-matches",
  "filtered-to-nothing",
  "permission-denied",
];

const EMPTY_ICONS: Record<EmptyStateId, LucideIcon> = {
  "nothing-yet": Users,
  "no-matches": Search,
  "filtered-to-nothing": ListFilter,
  "permission-denied": Lock,
};

/** Selected by kind, not by its position in the fixture array. */
const INTERNAL_NOTE = conversation.find(
  (message) => message.kind === "internal",
);

function FilterChip({ label }: { label: string }) {
  return (
    <Badge variant="secondary" className="gap-1 overflow-visible pe-1">
      {label}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        className={cn(
          "inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
          FOCUS_RING,
        )}
      >
        <X aria-hidden="true" className="size-3" />
      </button>
    </Badge>
  );
}

function FilterBar() {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_160px_160px_210px]">
        <div className="relative min-w-0">
          <Search
            aria-hidden="true"
            strokeWidth={1.5}
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            placeholder="Search number or subject"
            aria-label="Search tickets"
            className="ps-8 text-base"
          />
        </div>
        <Select items={STATUS_FILTER_ITEMS} defaultValue="open">
          <SelectTrigger
            aria-label="Filter by status"
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {STATUS_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select items={PRIORITY_FILTER_ITEMS} defaultValue="high">
          <SelectTrigger
            aria-label="Filter by priority"
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {PRIORITY_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select items={ASSIGNEE_FILTER_ITEMS} defaultValue="emma">
          <SelectTrigger
            aria-label="Filter by assignee"
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {ASSIGNEE_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <Separator className="my-3" />
      <div className="flex flex-wrap items-center gap-2">
        <span className={CAP}>Active</span>
        <FilterChip label="Status: Open" />
        <FilterChip label="Priority: High" />
        <FilterChip label="Assignee: Emma Hartley" />
        <button
          type="button"
          className={cn(
            CAP,
            "ms-auto rounded-md px-1.5 py-0.5 font-medium text-ring hover:underline",
            FOCUS_RING,
          )}
        >
          Clear all
        </button>
      </div>
    </div>
  );
}

function QueueTable({ rows, caption }: { rows: Ticket[]; caption: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table className="text-start">
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader className="bg-muted/40">
          <TableRow className="h-10 hover:bg-transparent">
            <TableHead scope="col" className="px-3">
              Ticket
            </TableHead>
            <TableHead scope="col" className="hidden px-3 md:table-cell">
              Status
            </TableHead>
            <TableHead scope="col" className="hidden px-3 md:table-cell">
              Priority
            </TableHead>
            <TableHead scope="col" className="hidden px-3 lg:table-cell">
              Assignee
            </TableHead>
            <TableHead scope="col" className="hidden px-3 lg:table-cell">
              Updated
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((ticket) => {
            const assignee = ticket.assigneeId
              ? personById[ticket.assigneeId]
              : null;

            return (
              <TableRow key={ticket.key}>
                <TableCell className="min-w-0 whitespace-normal px-3 py-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-2 size-1.5 shrink-0 rounded-full",
                        ticket.unread ? "bg-ring" : "bg-transparent",
                      )}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className={cn(CAP, "font-mono")}>
                          {ticket.key}
                        </span>
                        <span className={CAP}>
                          · {ticket.messageCount} messages
                        </span>
                      </div>
                      <a
                        href="#screens"
                        className={cn(
                          "mt-0.5 line-clamp-1 rounded-md text-base leading-[1.5] text-foreground hover:underline",
                          ticket.unread && "font-semibold",
                          FOCUS_RING,
                        )}
                      >
                        {ticket.subject}
                        {ticket.unread ? (
                          <span className="sr-only"> (unread)</span>
                        ) : null}
                      </a>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 md:hidden">
                        <StatusBadge status={ticket.status} />
                        <PriorityIndicator priority={ticket.priority} />
                        <span className={CAP}>
                          {assignee ? assignee.name : "Unassigned"} ·{" "}
                          {ticket.updatedAt}
                        </span>
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden px-3 py-2 md:table-cell">
                  <StatusBadge status={ticket.status} />
                </TableCell>
                <TableCell className="hidden px-3 py-2 md:table-cell">
                  <PriorityIndicator priority={ticket.priority} />
                </TableCell>
                <TableCell className="hidden px-3 py-2 lg:table-cell">
                  {assignee ? (
                    <div
                      className={cn(
                        CAP,
                        "flex items-center gap-2 text-foreground",
                      )}
                    >
                      <Initials initials={assignee.initials} size="sm" />
                      <span className="whitespace-nowrap">{assignee.name}</span>
                    </div>
                  ) : (
                    <span className={CAP}>Unassigned</span>
                  )}
                </TableCell>
                <TableCell className="hidden px-3 py-2 lg:table-cell">
                  <time
                    dateTime={ticket.updatedAtIso}
                    className={cn(CAP, "whitespace-nowrap")}
                  >
                    {ticket.updatedAt}
                  </time>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function QueueStateHeader() {
  return (
    <TableHeader className="bg-muted/40">
      <TableRow className="h-10 hover:bg-transparent">
        <TableHead scope="col" className="px-3">
          Ticket
        </TableHead>
        <TableHead scope="col" className="hidden px-3 md:table-cell">
          Status
        </TableHead>
        <TableHead scope="col" className="hidden px-3 md:table-cell">
          Priority
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function QueueStateLabel({ children }: { children: ReactNode }) {
  return (
    <p className={cn(CAP, "mb-2 font-medium text-foreground")}>{children}</p>
  );
}

/** Loading, error and stale are non-empty: each keeps the header and its shape. */
function QueueTableStates() {
  const staleRows = tickets.slice(0, 3);

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <div>
        <QueueStateLabel>Loading</QueueStateLabel>
        <div className={cn(PANEL, "overflow-hidden")}>
          <Table className="text-start">
            <TableCaption className="sr-only">
              Queue table loading three tickets
            </TableCaption>
            <QueueStateHeader />
            <TableBody aria-busy="true">
              {[0, 1, 2].map((row) => (
                <TableRow key={row} className="hover:bg-transparent">
                  <TableCell className="min-w-0 px-3 py-2">
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-2.5 w-16" />
                      <Skeleton className="h-3 w-full max-w-[28ch]" />
                    </div>
                  </TableCell>
                  <TableCell className="hidden px-3 py-2 md:table-cell">
                    <Skeleton className="h-5 w-20" />
                  </TableCell>
                  <TableCell className="hidden px-3 py-2 md:table-cell">
                    <Skeleton className="h-4 w-14" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <div>
        <QueueStateLabel>Error</QueueStateLabel>
        <div className={cn(PANEL, "overflow-hidden")}>
          <Table className="text-start">
            <TableCaption className="sr-only">
              Queue table that could not load
            </TableCaption>
            <QueueStateHeader />
            <TableBody>
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="px-3 py-3 whitespace-normal">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-3 py-3">
                    <p className={cn(BODY, "min-w-0 text-muted-foreground")}>
                      The queue could not be loaded. Nothing has changed.
                    </p>
                    <Button variant="outline" size="sm">
                      Retry
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      <div>
        <QueueStateLabel>Stale / partial</QueueStateLabel>
        <div className={cn(PANEL, "overflow-hidden")}>
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted px-3 py-2">
            <Clock3 aria-hidden="true" strokeWidth={1.5} className={GLYPH} />
            <p className={CAP}>
              Showing the last known queue. New replies may be missing.
            </p>
          </div>
          <Table className="text-start">
            <TableCaption className="sr-only">
              Queue table showing partially stale rows
            </TableCaption>
            <QueueStateHeader />
            <TableBody>
              {staleRows.map((ticket) => (
                <TableRow
                  key={ticket.key}
                  className="opacity-60 hover:bg-transparent"
                >
                  <TableCell className="min-w-0 px-3 py-2 whitespace-normal">
                    <span className={cn(CAP, "font-mono")}>{ticket.key}</span>
                    <span className="mt-0.5 line-clamp-1 block text-base leading-[1.5] text-foreground">
                      {ticket.subject}
                    </span>
                  </TableCell>
                  <TableCell className="hidden px-3 py-2 md:table-cell">
                    <StatusBadge status={ticket.status} />
                  </TableCell>
                  <TableCell className="hidden px-3 py-2 md:table-cell">
                    <PriorityIndicator priority={ticket.priority} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

function Pagination({
  from,
  to,
  total,
  totalPages,
}: {
  from: number;
  to: number;
  total: number;
  totalPages: number;
}) {
  return (
    <nav
      aria-label="Queue pages"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className={CAP}>
        Showing {from}–{to} of {total} tickets
      </p>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={from === 1}
          aria-label="Previous page"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          Previous
        </Button>
        {Array.from({ length: totalPages }, (_, index) => index + 1).map(
          (page) =>
            page === 1 ? (
              <span
                key={page}
                aria-current="page"
                className={cn(
                  CAP,
                  "inline-flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground",
                )}
              >
                {page}
              </span>
            ) : (
              <button
                key={page}
                type="button"
                className={cn(
                  CAP,
                  "inline-flex size-7 items-center justify-center rounded-full hover:bg-muted hover:text-foreground",
                  FOCUS_RING,
                )}
              >
                {page}
              </button>
            ),
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={totalPages === 1}
          aria-label="Next page"
        >
          Next
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
    </nav>
  );
}

function InternalNote({ message }: { message: Message }) {
  const author = personById[message.authorId];

  return (
    <article className="bg-muted px-4 py-4 sm:px-5">
      <div className="flex gap-3">
        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
          <Lock aria-hidden="true" strokeWidth={1.5} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={cn(CAP, "font-medium text-foreground")}>
              Internal note
            </span>
            <span className={CAP}>Only staff can see this</span>
            <time dateTime={message.atIso} className={cn(CAP, "ms-auto")}>
              {author.name} · {message.at}
            </time>
          </div>
          <p className="mt-1.5 max-w-[62ch] text-base leading-[1.65] text-foreground">
            {message.body}
          </p>
        </div>
      </div>
    </article>
  );
}

function ConfirmDialog() {
  return (
    <figure className="rounded-xl border border-border bg-background p-4 sm:p-6">
      <div className="mx-auto w-full max-w-[420px] rounded-xl border border-border bg-card p-5">
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
            <ShieldOff
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-4"
            />
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close dialog"
            aria-hidden="true"
            tabIndex={-1}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <h4 className="mt-3 text-lg leading-[26px] font-semibold text-foreground">
          Suspend Ruth Adeyemi?
        </h4>
        <p className="mt-2 text-base leading-[1.65] text-muted-foreground">
          Access ends immediately. Any tickets assigned to Ruth become
          unassigned. Her messages and history remain in the organisation.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-hidden="true"
            tabIndex={-1}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            aria-hidden="true"
            tabIndex={-1}
          >
            Suspend member
          </Button>
        </div>
      </div>
      <figcaption className={cn(CAP, "mx-auto mt-3 max-w-[420px] text-center")}>
        Static specimen. The live AlertDialog is in Extended primitives.
      </figcaption>
    </figure>
  );
}

function EmptyState({ id }: { id: EmptyStateId }) {
  const state = emptyStates[id];
  const Icon = EMPTY_ICONS[id];
  const primary = id === "nothing-yet" || id === "permission-denied";

  return (
    <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-card px-5 py-8 text-center">
      <span className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />
      </span>
      <p className={cn(CAP, "mt-4 font-medium")}>{state.label}</p>
      <h4 className="mt-1 max-w-[28ch] text-lg leading-[26px] text-foreground">
        {state.title}
      </h4>
      <p className="mt-2 max-w-[46ch] text-base leading-[1.65] text-muted-foreground">
        {state.body}
      </p>
      <Button
        variant={primary ? "default" : "outline"}
        size="sm"
        className="mt-4"
      >
        {state.action}
      </Button>
    </div>
  );
}

export function ProductVocabulary() {
  return (
    <Section
      id="product"
      title="Product vocabulary"
      description="The fixture rendered as the product renders it: five statuses, four priorities, the filter bar, all fourteen tickets, pagination, the non-empty table states, an internal note, a destructive confirmation and the four empty states."
    >
      <div className="space-y-10">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-4">
            <Subhead note={`${STATUSES.length} statuses`}>Status</Subhead>
            <ul className="flex flex-wrap gap-2">
              {STATUSES.map((status) => (
                <li key={status}>
                  <StatusBadge status={status} />
                </li>
              ))}
            </ul>
            <p className={cn(CAP, "mt-3 max-w-[48ch]")}>
              The dot and glyph are aria-hidden; the label names the state. The
              chip surface is neutral, never tinted.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <Subhead note={`${PRIORITIES.length} priorities`}>Priority</Subhead>
            <ul className="space-y-2">
              {PRIORITIES.map((priority) => (
                <li
                  key={priority}
                  className="flex items-center justify-between gap-4 border-b border-border pb-2 last:border-b-0 last:pb-0"
                >
                  <PriorityIndicator priority={priority} />
                  <span className={CAP}>
                    {priority === "urgent"
                      ? "Glyph, word and dot"
                      : "Glyph and word only"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <Subhead note="Search, three selects, removable chips">
            Filter bar
          </Subhead>
          <FilterBar />
        </div>

        <div>
          <Subhead note="All fourteen fixture tickets">Queue table</Subhead>
          <QueueTable
            rows={tickets}
            caption="Ticket queue, all fixture tickets"
          />
          <div className="mt-3">
            <Pagination
              from={1}
              to={tickets.length}
              total={tickets.length}
              totalPages={1}
            />
          </div>
        </div>

        <div>
          <Subhead note="Loading, error and stale keep the shape">
            Queue table states
          </Subhead>
          <QueueTableStates />
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <Subhead note="Lock, label, muted fill">Internal note</Subhead>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {INTERNAL_NOTE ? <InternalNote message={INTERNAL_NOTE} /> : null}
            </div>
            <p className={cn(CAP, "mt-2")}>
              Three signals before colour: the words “Internal note”, the lock
              glyph and the muted surface.
            </p>
          </div>
          <div>
            <Subhead note="Cites the consequence">Confirm dialog</Subhead>
            <ConfirmDialog />
            <p className={cn(CAP, "mt-2")}>
              A dialog is paper on the canvas. The controls in this static
              specimen are not interactive; the live AlertDialog is in Extended
              primitives.
            </p>
          </div>
        </div>

        <div>
          <Subhead note="Four causes, four exits">Empty states</Subhead>
          <div className="grid gap-4 sm:grid-cols-2">
            {EMPTY_STATE_IDS.map((id) => (
              <EmptyState key={id} id={id} />
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
