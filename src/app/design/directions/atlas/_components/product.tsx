import { clsx } from "cn";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AtSign,
  Bell,
  ChevronsUpDown,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  Clock3,
  FileText,
  LayoutDashboard,
  ListFilter,
  Lock,
  Mail,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Paperclip,
  Search,
  ShieldOff,
  TriangleAlert,
  UserCog,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
  auditEvents,
  conversation,
  emptyStates,
  invitations,
  members,
  notifications,
  personById,
  tickets,
  type EmptyStateId,
  type Message as MessageData,
  type Priority,
  type Ticket,
  type TicketStatus,
} from "../../_shared/content";
import {
  Avatar,
  Button,
  Chip,
  IconButton,
  Input,
  Select,
  Separator,
} from "./primitives";
import { TableShell, Td, Th } from "./guide";
/* ---------------------------------------------------------------------------
 * Status and priority. Exhaustive records: a missing key fails the build.
 * ------------------------------------------------------------------------- */

export const STATUS_GLYPH: Record<TicketStatus, LucideIcon> = {
  open: CircleDot,
  in_progress: CircleDashed,
  waiting_for_customer: Clock3,
  resolved: CircleCheck,
  closed: CircleSlash,
};

export const STATUS_DOT: Record<TicketStatus, string> = {
  open: "atlas:bg-cobalt",
  in_progress: "atlas:bg-emerald",
  waiting_for_customer:
    "atlas:border-[1.5px] atlas:border-cobalt atlas:bg-transparent",
  resolved: "atlas:border-[1.5px] atlas:border-emerald atlas:bg-transparent",
  closed: "atlas:border-[1.5px] atlas:border-line atlas:bg-transparent",
};

export function StatusBadge({
  status,
  showDot = true,
  tone = "canvas",
  className,
}: {
  status: TicketStatus;
  showDot?: boolean;
  tone?: "canvas" | "panel";
  className?: string;
}) {
  const Glyph = STATUS_GLYPH[status];

  return (
    <span
      className={clsx(
        "atlas:inline-flex atlas:min-h-6 atlas:items-center atlas:gap-1.5 atlas:whitespace-nowrap atlas:rounded-pill atlas:border atlas:border-silver atlas:px-2.5 atlas:py-0.5 atlas:text-caption atlas:leading-caption atlas:text-ink",
        tone === "canvas" ? "atlas:bg-mist" : "atlas:bg-snow",
        className,
      )}
    >
      {showDot ? (
        <span
          aria-hidden="true"
          className={clsx(
            "atlas:inline-block atlas:size-1.5 atlas:shrink-0 atlas:rounded-full",
            STATUS_DOT[status],
          )}
        />
      ) : null}
      <Glyph
        aria-hidden="true"
        strokeWidth={1.5}
        className="atlas:size-3.5 atlas:shrink-0"
      />
      <span>{STATUS_LABELS[status]}</span>
    </span>
  );
}

const PRIORITY_GLYPH: Record<Priority, LucideIcon> = {
  low: ArrowDown,
  normal: Minus,
  high: ArrowUp,
  urgent: TriangleAlert,
};

export function PriorityIndicator({
  priority,
  className,
}: {
  priority: Priority;
  className?: string;
}) {
  const Glyph = PRIORITY_GLYPH[priority];

  return (
    <span
      className={clsx(
        "atlas:inline-flex atlas:items-center atlas:gap-1.5 atlas:whitespace-nowrap atlas:text-caption atlas:leading-caption atlas:text-ink",
        className,
      )}
    >
      {priority === "urgent" ? (
        <span
          aria-hidden="true"
          className="atlas:inline-block atlas:size-1.5 atlas:shrink-0 atlas:rounded-full atlas:bg-coral"
        />
      ) : null}
      <Glyph
        aria-hidden="true"
        strokeWidth={1.5}
        className="atlas:size-3.5 atlas:shrink-0 atlas:text-graphite"
      />
      <span>{PRIORITY_LABELS[priority]}</span>
    </span>
  );
}

/* ---------------------------------------------------------------------------
 * Proof: the dot is redundant
 * ------------------------------------------------------------------------- */

export function StatusProof() {
  return (
    <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
      <div className="atlas:grid atlas:grid-cols-1 atlas:divide-y atlas:divide-silver atlas:sm:grid-cols-3 atlas:sm:divide-x atlas:sm:divide-y-0">
        <div className="atlas:p-4">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
            With dot
          </p>
          <ul className="atlas:mt-3 atlas:space-y-2">
            {STATUSES.map((status) => (
              <li key={status}>
                <StatusBadge status={status} />
              </li>
            ))}
          </ul>
        </div>
        <div className="atlas:p-4">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
            Dot removed
          </p>
          <ul className="atlas:mt-3 atlas:space-y-2">
            {STATUSES.map((status) => (
              <li key={status}>
                <StatusBadge status={status} showDot={false} />
              </li>
            ))}
          </ul>
          <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Glyph and label still name the state.
          </p>
        </div>
        <div className="atlas:p-4">
          <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
            Grayscale
          </p>
          <ul className="atlas:mt-3 atlas:space-y-2 atlas:saturate-0">
            {STATUSES.map((status) => (
              <li key={status}>
                <StatusBadge status={status} />
              </li>
            ))}
          </ul>
          <p className="atlas:mt-3 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Colour dropped, meaning kept.
          </p>
        </div>
      </div>
    </div>
  );
}

export function PriorityProof() {
  return (
    <div className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
      <ul className="atlas:divide-y atlas:divide-silver">
        {PRIORITIES.map((priority) => (
          <li
            key={priority}
            className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-4 atlas:px-4 atlas:py-2.5"
          >
            <PriorityIndicator priority={priority} />
            <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
              {priority === "urgent"
                ? "Only priority with a coloured dot"
                : "Glyph and label only"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Queue
 * ------------------------------------------------------------------------- */

function formatAbsolute(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(iso));
}

export function QueueRow({
  ticket,
  anchorPrefix = "queue",
}: {
  ticket: Ticket;
  anchorPrefix?: string;
}) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;
  const anchor = `atlas-${anchorPrefix}-${ticket.key}`;

  return (
    <tr
      id={anchor}
      className="atlas:border-b atlas:border-silver atlas:align-middle atlas:transition-colors atlas:duration-150 atlas:last:border-b-0 atlas:hover:bg-fog"
    >
      <Td dense>
        <div className="atlas:flex atlas:min-w-0 atlas:items-start atlas:gap-2">
          <span
            aria-hidden="true"
            className={clsx(
              "atlas:mt-2 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full",
              ticket.unread ? "atlas:bg-cobalt" : "atlas:bg-transparent",
            )}
          />
          <div className="atlas:min-w-0">
            <div className="atlas:flex atlas:items-baseline atlas:gap-2">
              <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                {ticket.key}
              </span>
              <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                ·
              </span>
              <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                {ticket.messageCount} messages
              </span>
            </div>
            <a
              href={`#${anchor}`}
              className={clsx(
                "atlas-focus-inset atlas:rounded-inline atlas:text-body atlas:leading-body-tight atlas:text-ink atlas:hover:text-ink atlas:sm:line-clamp-1",
                ticket.unread ? "atlas:font-semibold" : "atlas:font-normal",
              )}
            >
              {ticket.subject}
              {ticket.unread ? (
                <span className="atlas:sr-only"> (unread)</span>
              ) : null}
            </a>
            <div className="atlas:mt-1.5 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-x-3 atlas:gap-y-1 atlas:@3xl:hidden">
              <span className="atlas:flex atlas:items-center atlas:gap-3 atlas:@md:hidden">
                <StatusBadge status={ticket.status} />
                <PriorityIndicator priority={ticket.priority} />
              </span>
              <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                {assignee ? assignee.name : "Unassigned"} · {ticket.updatedAt}
              </span>
            </div>
          </div>
        </div>
      </Td>
      <Td dense className="atlas:hidden atlas:@md:table-cell">
        <StatusBadge status={ticket.status} />
      </Td>
      <Td dense className="atlas:hidden atlas:@md:table-cell">
        <PriorityIndicator priority={ticket.priority} />
      </Td>
      <Td dense className="atlas:hidden atlas:@3xl:table-cell">
        {assignee ? (
          <span className="atlas:flex atlas:items-center atlas:gap-2 atlas:text-caption atlas:leading-caption atlas:text-ink">
            <Avatar initials={assignee.initials} size="sm" />
            <span className="atlas:whitespace-nowrap">{assignee.name}</span>
          </span>
        ) : (
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Unassigned
          </span>
        )}
      </Td>
      <Td dense className="atlas:hidden atlas:@3xl:table-cell">
        <time
          dateTime={ticket.updatedAtIso}
          title={formatAbsolute(ticket.updatedAtIso)}
          className="atlas:whitespace-nowrap atlas:text-caption atlas:leading-caption atlas:text-smoke"
        >
          {ticket.updatedAt}
          <span className="atlas:sr-only">
            {" "}
            ({formatAbsolute(ticket.updatedAtIso)} UTC)
          </span>
        </time>
      </Td>
    </tr>
  );
}

export function QueueTable({
  rows = tickets,
  caption = "Ticket queue",
  anchorPrefix = "queue",
}: {
  rows?: Ticket[];
  caption?: string;
  anchorPrefix?: string;
}) {
  return (
    <TableShell caption={caption}>
      <thead>
        <tr>
          <Th>Ticket</Th>
          <Th className="atlas:hidden atlas:@md:table-cell">Status</Th>
          <Th className="atlas:hidden atlas:@md:table-cell">Priority</Th>
          <Th className="atlas:hidden atlas:@3xl:table-cell">Assignee</Th>
          <Th className="atlas:hidden atlas:@3xl:table-cell">Updated</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((ticket) => (
          <QueueRow
            key={ticket.key}
            ticket={ticket}
            anchorPrefix={anchorPrefix}
          />
        ))}
      </tbody>
    </TableShell>
  );
}

export function Pagination({
  page = 1,
  totalPages = 2,
  from = 1,
  to = 9,
  total = tickets.length,
  label = "Queue pages",
}: {
  page?: number;
  totalPages?: number;
  from?: number;
  to?: number;
  total?: number;
  label?: string;
}) {
  return (
    <nav
      aria-label={label}
      className="atlas:flex atlas:flex-wrap atlas:items-center atlas:justify-between atlas:gap-3"
    >
      <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
        Showing {from}–{to} of {total} tickets
      </p>
      <div className="atlas:flex atlas:items-center atlas:gap-1">
        <Button variant="ghost" size="sm" disabled aria-label="Previous page">
          <ArrowLeft
            aria-hidden="true"
            strokeWidth={1.5}
            className="atlas:size-3.5"
          />
          Previous
        </Button>
        {Array.from({ length: totalPages }, (_, index) => index + 1).map(
          (item) =>
            item === page ? (
              <span
                key={item}
                aria-current="page"
                className="atlas:inline-flex atlas:min-h-7 atlas:min-w-7 atlas:items-center atlas:justify-center atlas:rounded-pill atlas:bg-charcoal atlas:px-2 atlas:text-caption atlas:leading-caption atlas:text-snow"
              >
                {item}
              </span>
            ) : (
              <a
                key={item}
                href="#product"
                className="atlas-focus atlas:inline-flex atlas:min-h-7 atlas:min-w-7 atlas:items-center atlas:justify-center atlas:rounded-pill atlas:px-2 atlas:text-caption atlas:leading-caption atlas:text-graphite atlas:transition-colors atlas:duration-150 atlas:hover:bg-mist atlas:hover:text-ink"
              >
                {item}
              </a>
            ),
        )}
        <Button variant="ghost" size="sm" aria-label="Next page">
          Next
          <ArrowRight
            aria-hidden="true"
            strokeWidth={1.5}
            className="atlas:size-3.5"
          />
        </Button>
      </div>
    </nav>
  );
}

/* ---------------------------------------------------------------------------
 * Filters
 * ------------------------------------------------------------------------- */

export function FilterBar({
  active = true,
  count = 1,
}: {
  active?: boolean;
  count?: number;
}) {
  return (
    <div className="atlas:@container atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-3">
      <div className="atlas:flex atlas:flex-col atlas:gap-2 atlas:@3xl:flex-row atlas:@3xl:items-center">
        <div className="atlas:relative atlas:min-w-0 atlas:@3xl:w-56">
          <Search
            aria-hidden="true"
            strokeWidth={1.5}
            className="atlas:pointer-events-none atlas:absolute atlas:top-1/2 atlas:left-3 atlas:size-4 atlas:-translate-y-1/2 atlas:text-smoke"
          />
          <Input
            type="search"
            placeholder="Search number or subject"
            aria-label="Search tickets"
            className="atlas:pl-9"
          />
        </div>
        <div className="atlas:grid atlas:grid-cols-2 atlas:gap-2 atlas:@2xl:flex atlas:@2xl:flex-wrap atlas:@2xl:items-center">
          <Select
            aria-label="Filter by status"
            defaultValue={active ? "open" : "any"}
            className="atlas:@2xl:w-36"
          >
            <option value="any">Status: Any</option>
            <option value="open">Status: Open</option>
            <option value="in_progress">Status: In progress</option>
            <option value="waiting_for_customer">Status: Waiting</option>
            <option value="resolved">Status: Resolved</option>
            <option value="closed">Status: Closed</option>
          </Select>
          <Select
            aria-label="Filter by priority"
            defaultValue={active ? "high" : "any"}
            className="atlas:@2xl:w-36"
          >
            <option value="any">Priority: Any</option>
            <option value="low">Priority: Low</option>
            <option value="normal">Priority: Normal</option>
            <option value="high">Priority: High</option>
            <option value="urgent">Priority: Urgent</option>
          </Select>
          <Select
            aria-label="Filter by assignee"
            defaultValue={active ? "priya" : "any"}
            className="atlas:@2xl:w-40"
          >
            <option value="any">Assignee: Anyone</option>
            <option value="priya">Assignee: Priya Nair</option>
            <option value="maya">Assignee: Maya Okonkwo</option>
            <option value="daniel">Assignee: Daniel Reyes</option>
            <option value="tom">Assignee: Tom Becker</option>
          </Select>
        </div>
        <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-2 atlas:@3xl:ml-auto">
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            {count} {count === 1 ? "ticket" : "tickets"}
          </span>
          {active ? (
            <button
              type="button"
              className="atlas-focus atlas:rounded-pill atlas:px-2 atlas:py-1 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-cobalt atlas:transition-colors atlas:duration-150 atlas:hover:bg-mist"
            >
              Clear all
            </button>
          ) : null}
        </div>
      </div>
      {active ? (
        <>
          <Separator className="atlas:my-3" />
          <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-2">
            <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Active
            </span>
            <Chip removable>Status: Open</Chip>
            <Chip removable>Priority: High</Chip>
            <Chip removable>Assignee: Priya Nair</Chip>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Ticket structure
 * ------------------------------------------------------------------------- */

export function TicketHeader({ ticket }: { ticket: Ticket }) {
  const requester = personById[ticket.requesterId];

  return (
    <header>
      <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:justify-between atlas:gap-3">
        <div className="atlas:flex atlas:items-center atlas:gap-2">
          <a
            href="#product"
            className="atlas-focus atlas:inline-flex atlas:items-center atlas:gap-1 atlas:rounded-inline atlas:text-caption atlas:leading-caption atlas:text-smoke atlas:hover:text-cobalt"
          >
            <ArrowLeft
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5"
            />
            Queue
          </a>
          <span
            aria-hidden="true"
            className="atlas:text-caption atlas:text-smoke"
          >
            /
          </span>
          <span className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
            {ticket.key}
          </span>
        </div>
        <div className="atlas:flex atlas:items-center atlas:gap-2">
          <Button variant="secondary" size="sm">
            Change status
          </Button>
          <IconButton label="More ticket actions">
            <MoreHorizontal
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
        </div>
      </div>
      <h3 className="atlas:mt-3 atlas:max-w-[30ch] atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink">
        {ticket.subject}
      </h3>
      <div className="atlas:mt-3 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-x-3 atlas:gap-y-2">
        <StatusBadge status={ticket.status} />
        <PriorityIndicator priority={ticket.priority} />
        <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          <span className="atlas:inline-flex atlas:items-center atlas:gap-1.5">
            <Avatar initials={requester.initials} size="sm" />
            {requester.name}
          </span>
          {" · "}
          {requester.jobTitle}
          {" · "}
          {ticket.messageCount} messages
        </span>
      </div>
    </header>
  );
}

export function Message({ message }: { message: MessageData }) {
  const author = personById[message.authorId];

  return (
    <article className="atlas:flex atlas:gap-3 atlas:px-4 atlas:py-4 atlas:sm:gap-4 atlas:sm:px-5 atlas:sm:py-5">
      <Avatar initials={author.initials} size="md" className="atlas:mt-0.5" />
      <div className="atlas:min-w-0 atlas:flex-1">
        <div className="atlas:flex atlas:flex-wrap atlas:items-baseline atlas:gap-x-2 atlas:gap-y-0.5">
          <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            {author.name}
          </span>
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            {author.role === "customer" ? author.jobTitle : "Support"}
          </span>
          <time
            dateTime={message.atIso}
            className="atlas:ml-auto atlas:text-caption atlas:leading-caption atlas:text-smoke"
          >
            {message.at}
          </time>
        </div>
        <p className="atlas:mt-1.5 atlas:max-w-[62ch] atlas:text-body atlas:leading-body atlas:text-ink">
          {message.body}
        </p>
        {message.attachment ? (
          <span className="atlas:mt-3 atlas:inline-flex atlas:items-center atlas:gap-2 atlas:rounded-pill atlas:border atlas:border-silver atlas:bg-fog atlas:px-3 atlas:py-1.5 atlas:text-caption atlas:leading-caption atlas:text-ink">
            <Paperclip
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5 atlas:text-smoke"
            />
            {message.attachment.name}
            <span className="atlas:text-smoke">{message.attachment.size}</span>
          </span>
        ) : null}
      </div>
    </article>
  );
}

export function InternalNote({ message }: { message: MessageData }) {
  const author = personById[message.authorId];

  return (
    <article className="atlas:bg-mist atlas:px-4 atlas:py-4 atlas:sm:px-5 atlas:sm:py-5">
      <div className="atlas:flex atlas:gap-3 atlas:sm:gap-4">
        <span
          aria-hidden="true"
          className="atlas:mt-0.5 atlas:inline-flex atlas:size-8 atlas:shrink-0 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-silver atlas:bg-snow atlas:text-graphite"
        >
          <Lock strokeWidth={1.5} className="atlas:size-4" />
        </span>
        <div className="atlas:min-w-0 atlas:flex-1">
          <div className="atlas:flex atlas:flex-wrap atlas:items-baseline atlas:gap-x-2 atlas:gap-y-0.5">
            <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
              Internal note
            </span>
            <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Only staff can see this
            </span>
            <time
              dateTime={message.atIso}
              className="atlas:ml-auto atlas:text-caption atlas:leading-caption atlas:text-smoke"
            >
              {author.name} · {message.at}
            </time>
          </div>
          <p className="atlas:mt-1.5 atlas:max-w-[62ch] atlas:text-body atlas:leading-body atlas:text-ink">
            {message.body}
          </p>
        </div>
      </div>
    </article>
  );
}

export function Conversation({
  messages = conversation,
  publicOnly = false,
}: {
  messages?: MessageData[];
  publicOnly?: boolean;
}) {
  const visible = publicOnly
    ? messages.filter((message) => message.kind === "public")
    : messages;

  return (
    <div className="atlas:divide-y atlas:divide-silver">
      {visible.map((message) =>
        message.kind === "internal" ? (
          <InternalNote key={message.id} message={message} />
        ) : (
          <Message key={message.id} message={message} />
        ),
      )}
    </div>
  );
}

export function Composer({
  mode = "public",
  audience = "staff",
  id = "composer",
}: {
  mode?: "public" | "internal";
  audience?: "staff" | "customer";
  id?: string;
}) {
  const internal = mode === "internal";
  const customer = audience === "customer";
  const fieldId = `${id}-field`;

  return (
    <div
      className={clsx(
        "atlas:rounded-surface atlas:border atlas:border-silver",
        internal ? "atlas:bg-mist" : "atlas:bg-snow",
      )}
    >
      <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:justify-between atlas:gap-2 atlas:border-b atlas:border-silver atlas:px-3 atlas:py-2">
        {customer ? (
          <span className="atlas:flex atlas:items-center atlas:gap-1.5 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            <MessageSquare
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5 atlas:text-graphite"
            />
            Reply to Northwind Supply
          </span>
        ) : (
          <div
            role="group"
            aria-label="Message type"
            className="atlas:flex atlas:items-center atlas:gap-0.5 atlas:rounded-pill atlas:bg-fog atlas:p-0.5"
          >
            <button
              type="button"
              aria-pressed={!internal}
              className="atlas-focus atlas:rounded-pill atlas:border atlas:border-transparent atlas:px-3 atlas:py-1 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-graphite atlas:transition-colors atlas:duration-150 atlas:hover:text-ink atlas:aria-pressed:border-silver atlas:aria-pressed:bg-snow atlas:aria-pressed:text-ink"
            >
              Public reply
            </button>
            <button
              type="button"
              aria-pressed={internal}
              className="atlas-focus atlas:rounded-pill atlas:border atlas:border-transparent atlas:px-3 atlas:py-1 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-graphite atlas:transition-colors atlas:duration-150 atlas:hover:text-ink atlas:aria-pressed:border-silver atlas:aria-pressed:bg-snow atlas:aria-pressed:text-ink"
            >
              Internal note
            </button>
          </div>
        )}
        {customer ? (
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Elena Fischer · Field &amp; Co.
          </span>
        ) : internal ? (
          <span className="atlas:flex atlas:items-center atlas:gap-1.5 atlas:text-caption atlas:leading-caption atlas:text-graphite">
            <Lock
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5"
            />
            Staff only
          </span>
        ) : (
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Replying to Elena Fischer
          </span>
        )}
      </div>
      <label htmlFor={fieldId} className="atlas:sr-only">
        {internal
          ? "Write an internal note"
          : customer
            ? "Write a reply"
            : "Write a public reply"}
      </label>
      <textarea
        id={fieldId}
        rows={3}
        placeholder={
          internal
            ? "Add context for the team. Elena will not see this."
            : customer
              ? "Write a reply to Northwind Supply…"
              : "Write a reply to Elena…"
        }
        className="atlas-focus-inset atlas:block atlas:min-h-24 atlas:w-full atlas:resize-y atlas:border-0 atlas:bg-transparent atlas:px-4 atlas:py-3 atlas:text-body atlas:leading-body atlas:text-ink atlas:placeholder:text-smoke"
      />
      <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:justify-between atlas:gap-2 atlas:border-t atlas:border-silver atlas:px-3 atlas:py-2">
        <div className="atlas:flex atlas:items-center atlas:gap-1">
          <IconButton label="Attach a file">
            <Paperclip
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Up to 5 files, 10 MB each
          </span>
        </div>
        <div className="atlas:flex atlas:items-center atlas:gap-3">
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            ⌘↵ to send
          </span>
          <Button size="sm" variant={internal ? "secondary" : "primary"}>
            {internal ? "Add note" : "Send reply"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ContextRail({
  ticket,
  label = "Ticket context",
}: {
  ticket: Ticket;
  label?: string;
}) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;
  const requester = personById[ticket.requesterId];

  return (
    <aside
      aria-label={label}
      className="atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-mist"
    >
      <div className="atlas:border-b atlas:border-silver atlas:px-4 atlas:py-3">
        <h4 className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
          Context
        </h4>
      </div>
      <div className="atlas:divide-y atlas:divide-silver">
        <div className="atlas:px-4 atlas:py-3">
          <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Status
          </p>
          <div className="atlas:mt-1.5">
            <StatusBadge status={ticket.status} tone="panel" />
          </div>
        </div>
        <div className="atlas:px-4 atlas:py-3">
          <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Priority
          </p>
          <div className="atlas:mt-1.5">
            <PriorityIndicator priority={ticket.priority} />
          </div>
        </div>
        <div className="atlas:px-4 atlas:py-3">
          <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Assignee
          </p>
          <div className="atlas:mt-1.5 atlas:flex atlas:items-center atlas:gap-2">
            {assignee ? (
              <>
                <Avatar initials={assignee.initials} size="sm" />
                <span className="atlas:text-caption atlas:leading-caption atlas:text-ink">
                  {assignee.name}
                </span>
              </>
            ) : (
              <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                Unassigned
              </span>
            )}
          </div>
        </div>
        <div className="atlas:px-4 atlas:py-3">
          <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Requester
          </p>
          <p className="atlas:mt-1.5 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            {requester.name}
          </p>
          <p className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
            {requester.jobTitle}
          </p>
          <p className="atlas:mt-1 atlas:break-all atlas:text-caption atlas:leading-caption atlas:text-smoke">
            {requester.email}
          </p>
        </div>
        <div className="atlas:px-4 atlas:py-3">
          <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Attachments
          </p>
          <a
            href="#product"
            className="atlas-focus atlas:mt-1.5 atlas:inline-flex atlas:items-center atlas:gap-2 atlas:rounded-inline atlas:text-caption atlas:leading-caption atlas:text-cobalt atlas:hover:underline"
          >
            <FileText
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
            export-settings.pdf
          </a>
          <p className="atlas:mt-0.5 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            184 KB · today at 10:08
          </p>
        </div>
        <div className="atlas:px-4 atlas:py-3">
          <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Activity
          </p>
          <ul className="atlas:mt-1.5 atlas:space-y-1.5">
            <li className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
              Opened {formatAbsolute(conversation[0].atIso)} UTC
            </li>
            <li className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
              Last activity {ticket.updatedAt}
            </li>
            <li className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
              {ticket.messageCount} messages in this thread
            </li>
          </ul>
        </div>
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------------------
 * Members, invitations, audit
 * ------------------------------------------------------------------------- */

export function MemberRow({ memberId }: { memberId: string }) {
  const member = members.find((item) => item.id === memberId);

  if (!member) return null;

  const isOwner = member.role === "owner";
  const active = member.status === "active";

  return (
    <li className="atlas:flex atlas:flex-col atlas:gap-3 atlas:px-4 atlas:py-3 atlas:sm:flex-row atlas:sm:items-center">
      <div className="atlas:flex atlas:min-w-0 atlas:flex-1 atlas:items-center atlas:gap-3">
        <Avatar initials={member.initials} size="md" />
        <div className="atlas:min-w-0">
          <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-2">
            <span className="atlas:text-body atlas:leading-body-tight atlas:font-medium atlas:text-ink">
              {member.name}
            </span>
            <span className="atlas:inline-flex atlas:items-center atlas:gap-1 atlas:rounded-pill atlas:border atlas:border-silver atlas:bg-mist atlas:px-2 atlas:text-caption atlas:leading-caption atlas:text-graphite">
              {isOwner ? (
                <Lock
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="atlas:size-3"
                />
              ) : null}
              {member.role === "owner"
                ? "Owner"
                : member.role === "admin"
                  ? "Admin"
                  : member.role === "agent"
                    ? "Agent"
                    : "Customer"}
            </span>
          </div>
          <p className="atlas:truncate atlas:text-caption atlas:leading-caption atlas:text-smoke">
            {member.email}
          </p>
        </div>
      </div>
      <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-4 atlas:sm:gap-5">
        <span className="atlas:inline-flex atlas:items-center atlas:gap-1.5 atlas:text-caption atlas:leading-caption atlas:text-graphite">
          <span
            aria-hidden="true"
            className={clsx(
              "atlas:size-1.5 atlas:rounded-full",
              active
                ? "atlas:bg-emerald"
                : "atlas:border-[1.5px] atlas:border-line atlas:bg-transparent",
            )}
          />
          {active ? "Active" : "Suspended"}
        </span>
        <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke atlas:sm:w-28">
          Active {member.lastActive}
        </span>
        {isOwner ? (
          <span className="atlas:rounded-pill atlas:border atlas:border-silver atlas:bg-fog atlas:px-2.5 atlas:py-1 atlas:text-caption atlas:leading-caption atlas:text-graphite atlas:sm:w-9 atlas:sm:border-0 atlas:sm:bg-transparent atlas:sm:p-0">
            Protected
          </span>
        ) : (
          <IconButton label={`Actions for ${member.name}`}>
            <MoreHorizontal
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
        )}
      </div>
    </li>
  );
}

export function InvitationRow({ invitationId }: { invitationId: string }) {
  const invitation = invitations.find((item) => item.id === invitationId);

  if (!invitation) return null;

  const pending = invitation.status === "pending";

  return (
    <li className="atlas:flex atlas:flex-col atlas:gap-3 atlas:px-4 atlas:py-3 atlas:lg:flex-row atlas:lg:items-center">
      <div className="atlas:min-w-0 atlas:flex-1">
        <p className="atlas:break-all atlas:text-body atlas:leading-body-tight atlas:text-ink">
          {invitation.email}
        </p>
        <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          Invited by {invitation.invitedBy} · sent {invitation.sentAt} · expires{" "}
          {invitation.expiresAt}
        </p>
      </div>
      <div className="atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-3">
        <span className="atlas:text-caption atlas:leading-caption atlas:text-graphite">
          {invitation.role === "admin"
            ? "Admin"
            : invitation.role === "agent"
              ? "Agent"
              : "Customer"}
        </span>
        <StatusTag
          label={pending ? "Pending" : "Expired"}
          tone={pending ? "open" : "closed"}
        />
        {pending ? (
          <div className="atlas:flex atlas:items-center atlas:gap-1">
            <Button variant="ghost" size="sm">
              Resend
            </Button>
            <Button variant="danger" size="sm">
              Revoke
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="sm">
            Invite again
          </Button>
        )}
      </div>
    </li>
  );
}

function StatusTag({
  label,
  tone,
}: {
  label: string;
  tone: "open" | "closed";
}) {
  return (
    <span className="atlas:inline-flex atlas:min-h-6 atlas:items-center atlas:gap-1.5 atlas:whitespace-nowrap atlas:rounded-pill atlas:border atlas:border-silver atlas:bg-mist atlas:px-2.5 atlas:py-0.5 atlas:text-caption atlas:leading-caption atlas:text-ink">
      <span
        aria-hidden="true"
        className={clsx(
          "atlas:size-1.5 atlas:rounded-full",
          tone === "open"
            ? "atlas:bg-cobalt"
            : "atlas:border-[1.5px] atlas:border-line atlas:bg-transparent",
        )}
      />
      {label}
    </span>
  );
}

const AUDIT_ICON: Record<string, LucideIcon> = {
  invitation: Mail,
  membership: UserPlus,
  role: UserCog,
  suspension: ShieldOff,
};

export function AuditRow({ eventId }: { eventId: string }) {
  const event = auditEvents.find((item) => item.id === eventId);

  if (!event) return null;

  const Icon = AUDIT_ICON[event.kind];

  return (
    <li className="atlas:flex atlas:gap-3 atlas:px-4 atlas:py-3">
      <span
        aria-hidden="true"
        className="atlas:mt-0.5 atlas:inline-flex atlas:size-8 atlas:shrink-0 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-silver atlas:bg-mist atlas:text-graphite"
      >
        <Icon strokeWidth={1.5} className="atlas:size-4" />
      </span>
      <div className="atlas:min-w-0 atlas:flex-1">
        <p className="atlas:text-body atlas:leading-body-tight atlas:text-ink">
          <span className="atlas:font-medium">{event.actor}</span>{" "}
          <span className="atlas:text-graphite">
            {event.action.toLowerCase()}
          </span>{" "}
          <span>{event.target}</span>
        </p>
        <time
          dateTime={event.atIso}
          className="atlas:text-caption atlas:leading-caption atlas:text-smoke"
        >
          {event.at}
        </time>
      </div>
    </li>
  );
}

/* ---------------------------------------------------------------------------
 * Notifications
 * ------------------------------------------------------------------------- */

const NOTIFICATION_ICON: Record<string, LucideIcon> = {
  assigned: Users,
  reply: MessageSquare,
  status: CircleCheck,
  note: AtSign,
};

export function NotificationPanel() {
  const unread = notifications.filter((item) => item.unread).length;

  return (
    <div className="atlas:w-full atlas:max-w-[380px] atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
      <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-3 atlas:border-b atlas:border-silver atlas:px-4 atlas:py-3">
        <div className="atlas:flex atlas:items-center atlas:gap-2">
          <h4 className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
            Notifications
          </h4>
          <span className="atlas:rounded-pill atlas:border atlas:border-silver atlas:bg-mist atlas:px-2 atlas:text-caption atlas:leading-caption atlas:text-graphite">
            {unread} unread
          </span>
        </div>
        <IconButton label="Close notifications">
          <X aria-hidden="true" strokeWidth={1.5} className="atlas:size-4" />
        </IconButton>
      </div>
      <ul className="atlas:divide-y atlas:divide-silver">
        {notifications.map((item) => {
          const Icon = NOTIFICATION_ICON[item.kind];

          return (
            <li
              key={item.id}
              className={clsx(
                "atlas:flex atlas:gap-3 atlas:px-4 atlas:py-3",
                item.unread && "atlas:bg-fog",
              )}
            >
              <span
                aria-hidden="true"
                className="atlas:mt-0.5 atlas:inline-flex atlas:size-8 atlas:shrink-0 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-silver atlas:bg-mist atlas:text-graphite"
              >
                <Icon strokeWidth={1.5} className="atlas:size-4" />
              </span>
              <div className="atlas:min-w-0 atlas:flex-1">
                <p className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
                  {item.title}
                </p>
                <p className="atlas:truncate atlas:text-caption atlas:leading-caption atlas:text-smoke">
                  {item.detail}
                </p>
                <p className="atlas:mt-1 atlas:flex atlas:items-center atlas:gap-1.5">
                  {item.unread ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="atlas:size-1.5 atlas:rounded-full atlas:bg-cobalt"
                      />
                      <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-cobalt">
                        New
                      </span>
                    </>
                  ) : null}
                  <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                    {item.unread ? "· " : ""}
                    {item.at}
                  </span>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="atlas:border-t atlas:border-silver atlas:px-4 atlas:py-2.5">
        <button
          type="button"
          className="atlas-focus atlas:rounded-inline atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-cobalt atlas:hover:underline"
        >
          Mark all as read
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Dialog, empty states, refusal
 * ------------------------------------------------------------------------- */

export function ConfirmDialog() {
  return (
    <div className="atlas:relative atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-fog">
      <div
        aria-hidden="true"
        className="atlas:absolute atlas:inset-0 atlas:bg-scrim"
      />
      <div className="atlas:relative atlas:flex atlas:min-h-72 atlas:items-center atlas:justify-center atlas:p-4 atlas:sm:p-8">
        <div
          role="dialog"
          aria-labelledby="atlas-confirm-title"
          aria-describedby="atlas-confirm-body"
          className="atlas:w-full atlas:max-w-[420px] atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-5"
        >
          <div className="atlas:flex atlas:items-start atlas:justify-between atlas:gap-3">
            <span
              aria-hidden="true"
              className="atlas:inline-flex atlas:size-9 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-silver atlas:bg-mist atlas:text-graphite"
            >
              <ShieldOff strokeWidth={1.5} className="atlas:size-4" />
            </span>
            <IconButton label="Close dialog">
              <X
                aria-hidden="true"
                strokeWidth={1.5}
                className="atlas:size-4"
              />
            </IconButton>
          </div>
          <h4
            id="atlas-confirm-title"
            className="atlas:mt-3 atlas:text-heading-sm atlas:leading-heading-sm atlas:font-semibold atlas:text-ink"
          >
            Suspend Ruth Adeyemi?
          </h4>
          <p
            id="atlas-confirm-body"
            className="atlas:mt-2 atlas:text-body atlas:leading-body atlas:text-graphite"
          >
            Access ends immediately. Any tickets assigned to Ruth become
            unassigned. Her messages and history remain in the organisation.
          </p>
          <div className="atlas:mt-5 atlas:flex atlas:flex-wrap atlas:justify-end atlas:gap-2">
            <Button variant="secondary" size="sm">
              Cancel
            </Button>
            <Button variant="danger" size="sm">
              Suspend member
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ id }: { id: EmptyStateId }) {
  const state = emptyStates[id];
  const Icon =
    id === "nothing-yet"
      ? Users
      : id === "no-matches"
        ? Search
        : id === "filtered-to-nothing"
          ? ListFilter
          : Lock;
  const primary = id === "nothing-yet" || id === "permission-denied";

  return (
    <div className="atlas:flex atlas:h-full atlas:flex-col atlas:items-center atlas:justify-center atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:px-5 atlas:py-10 atlas:text-center">
      <span
        aria-hidden="true"
        className="atlas:inline-flex atlas:size-10 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-silver atlas:bg-mist atlas:text-graphite"
      >
        <Icon strokeWidth={1.5} className="atlas:size-5" />
      </span>
      <p className="atlas:mt-4 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
        {state.label}
      </p>
      <h4 className="atlas:mt-1 atlas:max-w-[28ch] atlas:text-heading-sm atlas:leading-heading-sm atlas:text-ink">
        {state.title}
      </h4>
      <p className="atlas:mt-2 atlas:max-w-[46ch] atlas:text-body atlas:leading-body atlas:text-graphite">
        {state.body}
      </p>
      <Button
        variant={primary ? "primary" : "secondary"}
        size="sm"
        className="atlas:mt-4"
      >
        {state.action}
      </Button>
    </div>
  );
}

export function AccessDenied() {
  const state = emptyStates["permission-denied"];

  return (
    <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-fog">
      <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-4 atlas:border-b atlas:border-silver atlas:bg-snow atlas:px-4 atlas:py-3">
        <span className="atlas:flex atlas:items-center atlas:gap-2">
          <span className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
            Northwind Supply
          </span>
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Support
          </span>
        </span>
        <Avatar initials="MO" size="sm" />
      </div>
      <div className="atlas:px-5 atlas:py-12">
        <div className="atlas:mx-auto atlas:max-w-[520px] atlas:text-center">
          <span
            aria-hidden="true"
            className="atlas:inline-flex atlas:size-10 atlas:items-center atlas:justify-center atlas:rounded-full atlas:border atlas:border-silver atlas:bg-snow atlas:text-graphite"
          >
            <Lock strokeWidth={1.5} className="atlas:size-5" />
          </span>
          <p className="atlas:mt-4 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-smoke">
            Access denied · P-23
          </p>
          <h4 className="atlas:mt-1 atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink">
            {state.title}
          </h4>
          <p className="atlas:mx-auto atlas:mt-2 atlas:max-w-[48ch] atlas:text-body atlas:leading-body atlas:text-graphite">
            {state.body}
          </p>
          <div className="atlas:mt-5 atlas:flex atlas:flex-wrap atlas:items-center atlas:justify-center atlas:gap-2">
            <Button size="sm">Go to the queue</Button>
            <Button variant="secondary" size="sm">
              Back to dashboard
            </Button>
          </div>
          <p className="atlas:mt-4 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Audit log · available to owners and admins
          </p>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Small composites used by the composition section
 * ------------------------------------------------------------------------- */

export function StaffSidebar({
  active = "Queues",
  label = "Staff sections",
}: {
  active?: string;
  label?: string;
}) {
  const items: Array<{ label: string; icon: LucideIcon }> = [
    { label: "Dashboard", icon: LayoutDashboard },
    { label: "Queues", icon: ListFilter },
    { label: "Members", icon: Users },
    { label: "Invitations", icon: Mail },
    { label: "Audit log", icon: FileText },
  ];

  return (
    <div className="atlas:flex atlas:h-full atlas:flex-col atlas:border-r atlas:border-silver atlas:bg-fog">
      <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-2 atlas:px-3 atlas:py-3">
        <span className="atlas:flex atlas:min-w-0 atlas:items-center atlas:gap-2">
          <span className="atlas:inline-flex atlas:size-7 atlas:shrink-0 atlas:items-center atlas:justify-center atlas:rounded-inline atlas:border atlas:border-silver atlas:bg-snow atlas:text-caption atlas:font-semibold atlas:text-ink">
            NS
          </span>
          <span className="atlas:min-w-0">
            <span className="atlas:block atlas:truncate atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
              Northwind Supply
            </span>
            <span className="atlas:block atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Team plan · Owner
            </span>
          </span>
        </span>
        <ChevronsUpDown
          aria-hidden="true"
          strokeWidth={1.5}
          className="atlas:size-4 atlas:shrink-0 atlas:text-smoke"
        />
      </div>
      <nav
        aria-label="Staff sections"
        className="atlas:mt-2 atlas:flex-1 atlas:px-2"
      >
        <ul className="atlas:space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.label === active;

            return (
              <li key={item.label}>
                <a
                  href="#composition"
                  aria-current={isActive ? "page" : undefined}
                  className={clsx(
                    "atlas-focus atlas:relative atlas:flex atlas:items-center atlas:gap-2.5 atlas:rounded-inline atlas:py-2 atlas:pr-2 atlas:pl-3 atlas:text-caption atlas:leading-caption atlas:transition-colors atlas:duration-150",
                    isActive
                      ? "atlas:bg-snow atlas:font-medium atlas:text-ink"
                      : "atlas:text-graphite atlas:hover:bg-mist atlas:hover:text-ink",
                  )}
                >
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="atlas:absolute atlas:top-1/2 atlas:left-0 atlas:h-4 atlas:w-0.5 atlas:-translate-y-1/2 atlas:rounded-pill atlas:bg-cobalt"
                    />
                  ) : null}
                  <Icon
                    aria-hidden="true"
                    strokeWidth={1.5}
                    className={clsx(
                      "atlas:size-4 atlas:shrink-0",
                      isActive ? "atlas:text-ink" : "atlas:text-smoke",
                    )}
                  />
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="atlas:border-t atlas:border-silver atlas:p-3">
        <div className="atlas:flex atlas:items-center atlas:gap-2">
          <Avatar initials="MO" size="sm" />
          <span className="atlas:min-w-0">
            <span className="atlas:block atlas:truncate atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
              Maya Okonkwo
            </span>
            <span className="atlas:block atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Owner
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function StaffTopbar({ title }: { title: string }) {
  return (
    <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-3 atlas:border-b atlas:border-silver atlas:bg-snow atlas:px-4 atlas:py-2.5">
      <div className="atlas:flex atlas:items-center atlas:gap-2">
        <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          Northwind Supply
        </span>
        <span
          aria-hidden="true"
          className="atlas:text-caption atlas:text-smoke"
        >
          /
        </span>
        <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
          {title}
        </span>
      </div>
      <div className="atlas:flex atlas:items-center atlas:gap-1">
        <span className="atlas:relative">
          <IconButton label="Notifications, 2 unread">
            <Bell
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
          <span
            aria-hidden="true"
            className="atlas:pointer-events-none atlas:absolute atlas:top-1 atlas:right-1 atlas:size-1.5 atlas:rounded-full atlas:bg-cobalt"
          />
        </span>
        <Avatar initials="MO" size="sm" />
      </div>
    </div>
  );
}
