import { clsx } from "cn";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  Clock3,
  Lock,
  Minus,
  Send,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import {
  PRIORITIES,
  PRIORITY_LABELS,
  ROLE_LABELS,
  STATUSES,
  STATUS_LABELS,
  conversation,
  conversationTicketKey,
  organisation,
  people,
  personById,
  tickets,
  type Message as MessageData,
  type Person,
  type Priority,
  type Ticket,
  type TicketStatus,
} from "../_data/content";

const CAP = "text-[13px] leading-5 text-muted-foreground";
const BODY = "text-base leading-[1.65] text-foreground";
const H = "text-[22px] leading-[30px] font-semibold text-foreground";
const PANEL = "rounded-xl border border-border bg-card";
const GLYPH = "size-3.5 shrink-0 text-muted-foreground";

/** Ten rows: TCK-1032 replaces the third duplicate open row so all five statuses show. */
const QUEUE = [
  ...tickets.slice(0, 4),
  ...tickets.filter((ticket) => ticket.key === "TCK-1032"),
  ...tickets.slice(5, 10),
];
const UNREAD = QUEUE.filter((ticket) => ticket.unread).length;
const TICKET =
  tickets.find((t) => t.key === conversationTicketKey) ?? tickets[0];
const CLOSED_TICKET =
  tickets.find((ticket) => ticket.key === "TCK-1032") ?? TICKET;
const CUSTOMER = personById["elena"];
const CUSTOMER_TICKETS = tickets.filter((t) => t.requesterId === CUSTOMER.id);
const CUSTOMER_UNREAD = CUSTOMER_TICKETS.filter((t) => t.unread).length;

const STATUS_ICONS: Record<TicketStatus, LucideIcon> = {
  open: CircleDot,
  in_progress: CircleDashed,
  waiting_for_customer: Clock3,
  resolved: CircleCheck,
  closed: CircleSlash,
};

const PRIORITY_ICONS: Record<Priority, LucideIcon> = {
  low: ArrowDown,
  normal: Minus,
  high: ArrowUp,
  urgent: TriangleAlert,
};

/** Customer-facing status: never expose the internal waiting vocabulary. */
const CUSTOMER_STATUS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Awaiting your reply",
  resolved: "Resolved",
  closed: "Closed",
};

const STATUS_FILTER = [
  { value: "any", label: "Status: Any" },
  ...STATUSES.map((value) => ({
    value,
    label: `Status: ${STATUS_LABELS[value]}`,
  })),
];
const PRIORITY_FILTER = [
  { value: "any", label: "Priority: Any" },
  ...PRIORITIES.map((value) => ({
    value,
    label: `Priority: ${PRIORITY_LABELS[value]}`,
  })),
];
const ASSIGNEE_FILTER = [
  { value: "any", label: "Assignee: Anyone" },
  ...people
    .filter((person) => person.role !== "customer")
    .map((person) => ({ value: person.id, label: `Assignee: ${person.name}` })),
];
const STATUS_ITEMS = STATUSES.map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));
const FILTERS = [
  { label: "Filter by status", items: STATUS_FILTER, className: "sm:w-36" },
  { label: "Filter by priority", items: PRIORITY_FILTER, className: "sm:w-36" },
  {
    label: "Filter by assignee",
    items: ASSIGNEE_FILTER,
    className: "col-span-2 sm:col-span-1 sm:w-44",
  },
];

function StatusBadge({
  status,
  customer = false,
}: {
  status: TicketStatus;
  customer?: boolean;
}) {
  const Icon = STATUS_ICONS[status];

  return (
    <Badge variant={customer ? "outline" : "secondary"} className="gap-1.5">
      <Icon aria-hidden="true" strokeWidth={1.5} className={GLYPH} />
      <span>{customer ? CUSTOMER_STATUS[status] : STATUS_LABELS[status]}</span>
    </Badge>
  );
}

function PriorityIndicator({ priority }: { priority: Priority }) {
  const Icon = PRIORITY_ICONS[priority];

  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 text-[13px] leading-5 whitespace-nowrap",
        priority === "low"
          ? "text-muted-foreground"
          : priority === "urgent"
            ? "text-destructive"
            : "text-foreground",
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

function AppBar({
  meta,
  person,
  unread,
  children,
}: {
  meta: string;
  person: Person;
  unread: number;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-border bg-card">
      <div
        className={clsx(
          "mx-auto flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6",
          children ? "max-w-[860px]" : "max-w-[1100px]",
        )}
      >
        <div className="min-w-0">
          <p className="truncate text-base leading-6 font-semibold text-foreground">
            {organisation.name}
          </p>
          <p className={clsx("truncate", CAP)}>{meta}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {children}
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Notifications, ${unread} unread`}
          >
            <Bell aria-hidden="true" className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Account menu for ${person.name}`}
          >
            <Avatar size="sm">
              <AvatarFallback>{person.initials}</AvatarFallback>
            </Avatar>
          </Button>
        </div>
      </div>
    </div>
  );
}

function QueueRow({ ticket }: { ticket: Ticket }) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;

  return (
    <TableRow className="h-14">
      <TableCell className={clsx("tabular-nums", CAP)}>{ticket.key}</TableCell>
      <TableCell>
        <Button
          variant="link"
          size="sm"
          nativeButton={false}
          render={<a href="#screen-ticket" />}
          className="h-auto max-w-[340px] justify-start overflow-hidden rounded-md p-0 text-left font-normal text-foreground"
        >
          <span className="truncate">{ticket.subject}</span>
        </Button>
      </TableCell>
      <TableCell>
        <StatusBadge status={ticket.status} />
      </TableCell>
      <TableCell>
        <PriorityIndicator priority={ticket.priority} />
      </TableCell>
      <TableCell className="text-[13px] leading-5 text-foreground">
        {assignee ? assignee.name : <span className={CAP}>Unassigned</span>}
      </TableCell>
      <TableCell className={clsx("whitespace-nowrap", CAP)}>
        {ticket.updatedAt}
      </TableCell>
    </TableRow>
  );
}

function QueueScreen() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background">
      <AppBar
        meta={`Queues · ${organisation.plan} plan · ${ROLE_LABELS[organisation.viewerRole]}`}
        person={personById["maya"]}
        unread={UNREAD}
      />
      <div className="mx-auto w-full max-w-[1100px] p-4 sm:p-6">
        <div className={clsx("p-3", PANEL)}>
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <Input
              type="search"
              placeholder="Search number or subject"
              aria-label="Search tickets"
              className="min-w-0 lg:w-64"
            />
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              {FILTERS.map((filter) => (
                <div key={filter.label} className={filter.className}>
                  <Select items={filter.items} defaultValue="any">
                    <SelectTrigger aria-label={filter.label} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {filter.items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={clsx("mt-4 min-w-0 overflow-x-auto", PANEL)}>
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {[
                  "Key",
                  "Subject",
                  "Status",
                  "Priority",
                  "Assignee",
                  "Updated",
                ].map((label) => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {QUEUE.map((ticket) => (
                <QueueRow key={ticket.key} ticket={ticket} />
              ))}
            </TableBody>
          </Table>
        </div>

        <p className="mt-2 text-[13px] leading-5 text-muted-foreground sm:hidden">
          Scroll sideways for status, priority and assignee.
        </p>

        <Pagination aria-label="Queue pages" className="mt-3 mx-0 w-auto">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious href="#screen-queue" />
            </PaginationItem>
            <PaginationItem>
              <PaginationNext href="#screen-queue" />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    </div>
  );
}

function MessageItem({ message }: { message: MessageData }) {
  const author = personById[message.authorId];
  const note = message.kind === "internal";

  return (
    <li
      className={clsx(
        "flex gap-3 px-4 py-4 sm:gap-4 sm:px-5 sm:py-5",
        note && "bg-muted",
      )}
    >
      {note ? (
        <span
          aria-hidden="true"
          className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground"
        >
          <Lock strokeWidth={1.5} className="size-4" />
        </span>
      ) : (
        <Avatar className="mt-0.5">
          <AvatarFallback>{author.initials}</AvatarFallback>
        </Avatar>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[13px] leading-5 font-medium text-foreground">
            {note ? "Internal note" : author.name}
          </span>
          <span className={CAP}>{note ? "Only staff can see this" : null}</span>
          <time dateTime={message.atIso} className={clsx("ml-auto", CAP)}>
            {note ? `${author.name} · ` : null}
            {message.at}
          </time>
        </div>
        <p className={clsx("mt-1.5 max-w-[62ch]", BODY)}>{message.body}</p>
      </div>
    </li>
  );
}

function Conversation({ publicOnly = false }: { publicOnly?: boolean }) {
  const messages = publicOnly
    ? conversation.filter((message) => message.kind === "public")
    : conversation;

  return (
    <ol aria-label="Conversation" className="divide-y divide-border">
      {messages.map((message) => (
        <MessageItem key={message.id} message={message} />
      ))}
    </ol>
  );
}

function Composer({ audience }: { audience: "staff" | "customer" }) {
  const customer = audience === "customer";

  return (
    <div className={PANEL}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        {customer ? (
          <p className="text-[13px] leading-5 font-medium text-foreground">
            Reply to Northwind Supply
          </p>
        ) : (
          <ToggleGroup defaultValue={["public"]} aria-label="Message type">
            <ToggleGroupItem value="public" className="text-[13px]">
              Public reply
            </ToggleGroupItem>
            <ToggleGroupItem value="internal" className="gap-1.5 text-[13px]">
              <Lock aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
              Internal note
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>
      <div className="p-3">
        <Textarea
          id={customer ? "customer-reply" : "staff-reply"}
          rows={4}
          aria-label="Write a reply"
          placeholder="Write a reply…"
          className="min-h-24 text-base"
        />
      </div>
      <div className="flex justify-end border-t border-border px-3 py-2">
        <Button>
          <Send aria-hidden="true" className="size-4" />
          Send reply
        </Button>
      </div>
    </div>
  );
}

const HISTORY = [
  ["Elena Fischer opened the request", conversation[0]],
  ["Daniel added an internal note", conversation[3]],
  ["Priya sent the last reply", conversation[5]],
] as const;

function RailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <p className={CAP}>{label}</p>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

function ContextRail({ ticket }: { ticket: Ticket }) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;
  const requester = personById[ticket.requesterId];

  return (
    <aside
      aria-label="Ticket context"
      className="self-start rounded-xl border border-border bg-muted"
    >
      <div className="divide-y divide-border">
        <RailRow label="Assignee">
          <p className="text-[13px] leading-5 font-medium text-foreground">
            {assignee ? assignee.name : "Unassigned"}
          </p>
        </RailRow>
        <RailRow label="Priority">
          <PriorityIndicator priority={ticket.priority} />
        </RailRow>
        <RailRow label="Status">
          <Select items={STATUS_ITEMS} defaultValue={ticket.status}>
            <SelectTrigger aria-label="Ticket status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" className="mt-2 w-full">
            Update status
          </Button>
        </RailRow>
        <RailRow label="Requester">
          <p className="text-[13px] leading-5 font-medium text-foreground">
            {requester.name}
          </p>
          <p className={clsx("break-all", CAP)}>{requester.email}</p>
        </RailRow>
        <RailRow label="Attachment">
          <p className="text-[13px] leading-5 text-foreground">
            export-settings.pdf
          </p>
          <p className={CAP}>184 KB</p>
        </RailRow>
        <RailRow label="History">
          <ol className="space-y-1">
            {HISTORY.map(([label, message]) => (
              <li key={label} className={CAP}>
                <span className="text-foreground">{label}</span> ·{" "}
                <time dateTime={message.atIso}>{message.at}</time>
              </li>
            ))}
          </ol>
        </RailRow>
      </div>
    </aside>
  );
}

function TicketHeader({ ticket }: { ticket: Ticket }) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;

  return (
    <header>
      <p className={clsx("tabular-nums", CAP)}>{ticket.key}</p>
      <h4 className={clsx("mt-1 max-w-[34ch]", H)}>{ticket.subject}</h4>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge status={ticket.status} />
        <PriorityIndicator priority={ticket.priority} />
        <span className={CAP}>{assignee ? assignee.name : "Unassigned"}</span>
      </div>
    </header>
  );
}

function TicketDetailScreen() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background p-4 sm:p-6">
      <TicketHeader ticket={TICKET} />
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-4">
          <div className={clsx("overflow-hidden", PANEL)}>
            <Conversation />
          </div>
          <Composer audience="staff" />
        </div>
        <ContextRail ticket={TICKET} />
      </div>
    </div>
  );
}

function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background">
      <AppBar
        meta="Customer support"
        person={CUSTOMER}
        unread={CUSTOMER_UNREAD}
      >
        <span className="px-3 text-[13px] leading-5 font-medium text-foreground">
          Your requests
        </span>
        <Button>New request</Button>
      </AppBar>
      <div className="mx-auto w-full max-w-[860px] space-y-10 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </div>
    </div>
  );
}

function CustomerRequests() {
  return (
    <div>
      <h4 className={H}>Your requests</h4>
      <p className={clsx("mt-1", CAP)}>
        {CUSTOMER.jobTitle} · {CUSTOMER_TICKETS.length} requests
      </p>
      <div className={clsx("mt-4 overflow-hidden", PANEL)}>
        <ul className="divide-y divide-border">
          {CUSTOMER_TICKETS.map((ticket) => (
            <li key={ticket.key}>
              <Button
                variant="ghost"
                nativeButton={false}
                render={
                  <a
                    href={
                      ticket.key === CLOSED_TICKET.key
                        ? "#customer-closed"
                        : "#customer-detail"
                    }
                  />
                }
                className="h-auto w-full justify-start rounded-none px-4 py-3 text-left focus-visible:-outline-offset-2"
              >
                <span className="min-w-0">
                  <span className={clsx("block tabular-nums", CAP)}>
                    {ticket.key}
                  </span>
                  <span className="mt-0.5 block text-base leading-6 text-foreground">
                    {ticket.subject}
                  </span>
                  <span className="mt-1.5 block">
                    <StatusBadge status={ticket.status} customer />
                  </span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function CustomerRequestDetail() {
  return (
    <div
      id="customer-detail"
      className="scroll-mt-36 border-t border-border pt-8 sm:scroll-mt-24"
    >
      <p className={clsx("tabular-nums", CAP)}>Request {TICKET.key}</p>
      <h4 className={clsx("mt-1 max-w-[34ch]", H)}>{TICKET.subject}</h4>
      <div className="mt-3">
        <StatusBadge status={TICKET.status} customer />
      </div>
      <div className={clsx("mt-5 overflow-hidden", PANEL)}>
        <Conversation publicOnly />
      </div>
      <div className="mt-4">
        <Composer audience="customer" />
      </div>
      <div className="mt-4 rounded-xl border border-border bg-muted px-4 py-3">
        <p className="text-[13px] leading-5 text-muted-foreground">
          <span className="font-medium text-foreground">
            Open state: you can reply.
          </span>{" "}
          This request stays open while staff work on it; add a reply whenever
          you have more detail.
        </p>
      </div>
    </div>
  );
}

function ClosedRequestSpecimen() {
  return (
    <div
      id="customer-closed"
      className="scroll-mt-36 border-t border-border pt-8 sm:scroll-mt-24"
    >
      <p className={clsx("tabular-nums", CAP)}>Request {CLOSED_TICKET.key}</p>
      <h4 className={clsx("mt-1 max-w-[34ch]", H)}>{CLOSED_TICKET.subject}</h4>
      <div className="mt-3">
        <StatusBadge status={CLOSED_TICKET.status} customer />
      </div>
      <div className="mt-4 rounded-xl border border-border bg-muted px-4 py-3">
        <p className="text-[13px] leading-5 text-muted-foreground">
          <span className="font-medium text-foreground">
            Closed state: this request is closed; staff can reopen it.
          </span>{" "}
          The conversation stays readable if you need to refer back to it.
        </p>
      </div>
    </div>
  );
}

const SECTIONS = [
  { id: "screen-queue", title: "Staff queue", content: <QueueScreen /> },
  {
    id: "screen-ticket",
    title: "Ticket detail",
    content: <TicketDetailScreen />,
  },
  {
    id: "screen-customer",
    title: "Customer shell",
    content: (
      <CustomerShell>
        <CustomerRequests />
        <CustomerRequestDetail />
        <ClosedRequestSpecimen />
      </CustomerShell>
    ),
  },
] as const;

export function Screens() {
  return (
    <div className="space-y-14">
      {SECTIONS.map(({ id, title, content }) => (
        <section
          key={id}
          id={id}
          className="scroll-mt-36 border-t border-border pt-10 first:border-t-0 first:pt-0 sm:scroll-mt-24"
        >
          <h3 className={H}>{title}</h3>
          <div className="mt-6">{content}</div>
        </section>
      ))}
    </div>
  );
}
