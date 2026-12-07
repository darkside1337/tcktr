import { clsx } from "cn";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  FileText,
  ListFilter,
  Lock,
  Minus,
  Paperclip,
  Search,
  Send,
  UserRound,
  X,
} from "lucide-react";

import {
  ROLE_LABELS,
  conversation,
  personById,
  tickets,
} from "../../_shared/content";
import type { Message, Ticket } from "../../_shared/content";
import type { ReactNode } from "react";
import { PriorityIndicator, StatusBadge } from "./status";
import {
  Avatar,
  Button,
  Checkbox,
  IconButton,
  Input,
  Kbd,
  RelativeTime,
  Skeleton,
  Textarea,
} from "./ui";

function absolute(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/* --------------------------------- FilterBar -------------------------------- */

export function FilterBar({
  count = 14,
  showChips = true,
}: {
  count?: number;
  showChips?: boolean;
}) {
  return (
    <div className="ink:flex ink:flex-col ink:gap-3">
      <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
        <div className="ink:w-full ink:sm:w-60">
          <Input
            aria-label="Search tickets by number or subject"
            placeholder="Search number or subject"
            leadingIcon={<Search className="ink:size-3.5" />}
          />
        </div>
        <Button variant="outline" size="sm">
          <ListFilter className="ink:size-3.5" aria-hidden="true" />
          Status
          <ChevronDown className="ink:size-3" aria-hidden="true" />
        </Button>
        <Button variant="outline" size="sm">
          Priority
          <ChevronDown className="ink:size-3" aria-hidden="true" />
        </Button>
        <Button variant="outline" size="sm">
          Assignee
          <ChevronDown className="ink:size-3" aria-hidden="true" />
        </Button>
        <span className="ink-num ink:ml-auto ink:text-small ink:text-muted">
          {count} tickets
        </span>
      </div>
      {showChips ? (
        <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
          <span className="ink-micro ink:text-muted">Filters</span>
          <span className="ink:inline-flex ink:h-7 ink:items-center ink:gap-1 ink:rounded-tag ink:border ink:border-control ink:pl-2.5 ink:text-[0.6875rem] ink:font-medium ink:text-ink">
            <span className="ink:text-muted">Status:</span> Open
            <button
              type="button"
              aria-label="Remove status filter"
              className="ink:inline-flex ink:size-6 ink:items-center ink:justify-center ink:rounded-tag ink-transition ink:text-muted ink:hover:bg-wash ink:hover:text-ink"
            >
              <X className="ink:size-3" aria-hidden="true" />
            </button>
          </span>
          <span className="ink:inline-flex ink:h-7 ink:items-center ink:gap-1 ink:rounded-tag ink:border ink:border-control ink:pl-2.5 ink:text-[0.6875rem] ink:font-medium ink:text-ink">
            <span className="ink:text-muted">Priority:</span> Urgent
            <button
              type="button"
              aria-label="Remove priority filter"
              className="ink:inline-flex ink:size-6 ink:items-center ink:justify-center ink:rounded-tag ink-transition ink:text-muted ink:hover:bg-wash ink:hover:text-ink"
            >
              <X className="ink:size-3" aria-hidden="true" />
            </button>
          </span>
          <span className="ink:inline-flex ink:h-7 ink:items-center ink:gap-1 ink:rounded-tag ink:border ink:border-control ink:pl-2.5 ink:text-[0.6875rem] ink:font-medium ink:text-ink">
            <span className="ink:text-muted">Assignee:</span> Unassigned
            <button
              type="button"
              aria-label="Remove assignee filter"
              className="ink:inline-flex ink:size-6 ink:items-center ink:justify-center ink:rounded-tag ink-transition ink:text-muted ink:hover:bg-wash ink:hover:text-ink"
            >
              <X className="ink:size-3" aria-hidden="true" />
            </button>
          </span>
          <Button variant="link" size="xs" className="ink:ml-1">
            Clear all
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------- Queue ---------------------------------- */

export function QueueTable({ rows }: { rows: Ticket[] }) {
  return (
    <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line">
      <table className="ink:w-full ink:table-fixed ink:border-collapse ink:text-left">
        <caption className="ink:sr-only">
          {rows.length} of {tickets.length} tickets in Northwind Supply, ordered
          by last activity.
        </caption>
        <thead>
          <tr className="ink:border-b ink:border-line">
            <th
              scope="col"
              className="ink:w-[5rem] ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase"
            >
              Ticket
            </th>
            <th
              scope="col"
              className="ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase"
            >
              Subject
            </th>
            <th
              scope="col"
              className="ink:w-[9.25rem] ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase"
            >
              Status
            </th>
            <th
              scope="col"
              className="ink:w-[5.5rem] ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase"
            >
              Priority
            </th>
            <th
              scope="col"
              className="ink:w-[7.5rem] ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase"
            >
              Assignee
            </th>
            <th
              scope="col"
              className="ink:w-[7.25rem] ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase"
            >
              Updated
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((ticket) => {
            const assignee = ticket.assigneeId
              ? personById[ticket.assigneeId]
              : null;

            return (
              <tr
                key={ticket.key}
                className="ink-transition ink:h-10 ink:border-b ink:border-line ink:last:border-0 ink:hover:bg-wash"
              >
                <td className="ink:h-10 ink:px-3">
                  <span className="ink-num ink:text-[0.6875rem] ink:whitespace-nowrap ink:font-medium ink:text-muted">
                    {ticket.key}
                  </span>
                </td>
                <td className="ink:h-10 ink:px-3">
                  <a
                    href="#ticket-detail"
                    data-focus-inset
                    className="ink:-mx-1 ink:flex ink:items-center ink:gap-2 ink:rounded-[3px] ink:px-1 ink:py-1.5 ink:text-body ink:text-ink ink:hover:underline ink:hover:decoration-control ink:hover:underline-offset-4"
                  >
                    <span className="ink:sr-only">{ticket.key}: </span>
                    {ticket.unread ? (
                      <span className="ink:size-1.5 ink:shrink-0 ink:rounded-tag ink:bg-ink">
                        <span className="ink:sr-only">Unread. </span>
                      </span>
                    ) : null}
                    <span
                      className={clsx(
                        "ink:truncate",
                        ticket.unread ? "ink:font-semibold" : "ink:font-normal",
                      )}
                    >
                      {ticket.subject}
                    </span>
                  </a>
                </td>
                <td className="ink:h-10 ink:px-3">
                  <StatusBadge status={ticket.status} />
                </td>
                <td className="ink:h-10 ink:px-3">
                  <PriorityIndicator priority={ticket.priority} />
                </td>
                <td className="ink:h-10 ink:px-3">
                  {assignee ? (
                    <span className="ink:flex ink:min-w-0 ink:items-center ink:gap-1.5">
                      <Avatar
                        initials={assignee.initials}
                        name={assignee.name}
                        size="xs"
                        decorative
                      />
                      <span className="ink:truncate ink:text-small ink:text-ink-2">
                        {assignee.name.split(" ")[0]}
                      </span>
                    </span>
                  ) : (
                    <span className="ink:flex ink:items-center ink:gap-1.5 ink:text-small ink:text-muted">
                      <span className="ink:flex ink:size-6 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-dashed ink:border-control">
                        <Minus className="ink:size-2.5" aria-hidden="true" />
                      </span>
                      Unassigned
                    </span>
                  )}
                </td>
                <td className="ink:h-10 ink:px-3">
                  <RelativeTime
                    iso={ticket.updatedAtIso}
                    relative={ticket.updatedAt}
                    absolute={absolute(ticket.updatedAtIso)}
                    className="ink:whitespace-nowrap"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function QueueList({ rows }: { rows: Ticket[] }) {
  return (
    <ul className="ink:divide-y ink:divide-line ink:rounded-panel ink:border ink:border-line">
      {rows.map((ticket) => {
        const assignee = ticket.assigneeId
          ? personById[ticket.assigneeId]
          : null;

        return (
          <li key={ticket.key}>
            <a
              href="#ticket-detail"
              data-focus-inset
              className="ink-transition ink:flex ink:flex-col ink:gap-1 ink:px-3 ink:py-2.5 ink:hover:bg-wash"
            >
              <span className="ink:flex ink:items-center ink:gap-2">
                <span className="ink-num ink:shrink-0 ink:text-[0.6875rem] ink:whitespace-nowrap ink:font-medium ink:text-muted">
                  {ticket.key}
                </span>
                <StatusBadge status={ticket.status} />
                <PriorityIndicator priority={ticket.priority} />
                <RelativeTime
                  iso={ticket.updatedAtIso}
                  relative={ticket.updatedAt}
                  absolute={absolute(ticket.updatedAtIso)}
                  className="ink:ml-auto ink:shrink-0"
                />
              </span>
              <span className="ink:flex ink:min-w-0 ink:items-center ink:gap-2">
                {ticket.unread ? (
                  <span className="ink:size-1.5 ink:shrink-0 ink:rounded-tag ink:bg-ink">
                    <span className="ink:sr-only">Unread. </span>
                  </span>
                ) : null}
                <span
                  className={clsx(
                    "ink:truncate ink:text-body",
                    ticket.unread ? "ink:font-semibold" : "ink:font-normal",
                  )}
                >
                  {ticket.subject}
                </span>
                <span className="ink:ml-auto ink:shrink-0 ink:text-small ink:text-muted">
                  {assignee ? assignee.name.split(" ")[0] : "Unassigned"}
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/* The row used by the state matrix and the narrow composition. */
export function QueueRow({
  ticket,
  className,
  loading,
  disabled,
  selected,
  invalid,
  readOnly,
}: {
  ticket: Ticket;
  className?: string;
  loading?: boolean;
  disabled?: boolean;
  selected?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
}) {
  return (
    <div
      className={clsx(
        "ink-transition ink:flex ink:w-full ink:min-w-0 ink:flex-col ink:gap-1 ink:border-b ink:border-line ink:bg-paper ink:px-2.5 ink:py-2",
        !disabled && !readOnly && "ink:hover:bg-wash",
        selected && "ink-force-selected",
        disabled && "ink:cursor-not-allowed ink:border-l-2 ink:border-l-line",
        invalid && "ink:border-l-2 ink:border-l-ink",
        className,
      )}
    >
      <div className="ink:flex ink:min-w-0 ink:items-center ink:gap-2">
        <span className="ink-num ink:shrink-0 ink:text-[0.625rem] ink:font-medium ink:text-muted">
          {ticket.key}
        </span>
        {loading ? (
          <Skeleton className="ink:h-3.5 ink:w-24" />
        ) : (
          <>
            <StatusBadge status={ticket.status} />
            <PriorityIndicator priority={ticket.priority} />
            {disabled ? (
              <span className="ink:ml-auto ink:text-[0.625rem] ink:font-medium ink:text-muted">
                Disabled
              </span>
            ) : invalid ? (
              <span
                className="ink:ml-auto ink:flex ink:items-center ink:gap-1 ink:text-[0.625rem] ink:font-medium ink:text-ink"
                title="This ticket changed while you were working"
              >
                <CircleAlert className="ink:size-3" aria-hidden="true" />
                Review
              </span>
            ) : readOnly ? (
              <span className="ink:ml-auto ink:text-[0.625rem] ink:text-muted">
                Read only
              </span>
            ) : null}
          </>
        )}
      </div>
      <div className="ink:flex ink:min-w-0 ink:items-center ink:gap-1.5">
        {ticket.unread ? (
          <span className="ink:size-1.5 ink:shrink-0 ink:rounded-tag ink:bg-ink">
            <span className="ink:sr-only">Unread. </span>
          </span>
        ) : null}
        {loading ? (
          <Skeleton className="ink:h-4 ink:w-full ink:max-w-52" />
        ) : (
          <span
            className={clsx(
              "ink:min-w-0 ink:flex-1 ink:truncate ink:text-small",
              ticket.unread ? "ink:font-semibold" : "ink:font-normal",
              disabled ? "ink:text-muted" : "ink:text-ink",
            )}
          >
            {ticket.subject}
          </span>
        )}
      </div>
    </div>
  );
}

/* -------------------------------- Pagination -------------------------------- */

export function Pagination() {
  return (
    <nav
      aria-label="Queue pagination"
      className="ink:flex ink:flex-wrap ink:items-center ink:justify-between ink:gap-3"
    >
      <p className="ink-num ink:text-small ink:text-muted">1–8 of 14 tickets</p>
      <div className="ink:flex ink:items-center ink:gap-1">
        <IconButton label="Previous page" size="xs" variant="ghost" disabled>
          <ChevronLeft className="ink:size-3.5" aria-hidden="true" />
        </IconButton>
        <span
          aria-current="page"
          className="ink-num ink:inline-flex ink:h-7 ink:w-7 ink:items-center ink:justify-center ink:rounded-control ink:border ink:border-ink ink:bg-paper ink:text-[0.75rem] ink:font-semibold ink:text-ink"
        >
          1
        </span>
        <Button variant="ghost" size="xs" className="ink:w-7 ink:px-0">
          2
        </Button>
        <IconButton label="Next page" size="xs" variant="outline">
          <ChevronRight className="ink:size-3.5" aria-hidden="true" />
        </IconButton>
      </div>
    </nav>
  );
}

/* ------------------------------- Ticket detail ------------------------------ */

export function TicketHeader({ ticket = tickets[0] }: { ticket?: Ticket }) {
  const requester = personById[ticket.requesterId];

  return (
    <header className="ink:flex ink:flex-col ink:gap-3 ink:border-b ink:border-line ink:pb-4">
      <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2 ink:text-small ink:text-muted">
        <a
          href="#composition"
          className="ink:inline-flex ink:items-center ink:gap-1 ink:rounded-[3px] ink:underline ink:decoration-control ink:underline-offset-4 ink:hover:decoration-ink"
        >
          <ArrowLeft className="ink:size-3" aria-hidden="true" />
          Inbox
        </a>
        <span aria-hidden="true">/</span>
        <span className="ink-num">{ticket.key}</span>
        <span aria-hidden="true">·</span>
        <span className="ink-num">{ticket.messageCount} messages</span>
      </div>
      <div className="ink:flex ink:flex-wrap ink:items-start ink:justify-between ink:gap-3">
        <h4 className="ink:max-w-[46ch] ink:text-title">{ticket.subject}</h4>
        <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
          <StatusBadge status={ticket.status} />
          <PriorityIndicator priority={ticket.priority} />
        </div>
      </div>
      <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-x-3 ink:gap-y-2 ink:text-small ink:text-muted">
        <span>
          Requested by{" "}
          <span className="ink:font-medium ink:text-ink">{requester.name}</span>
        </span>
        <span aria-hidden="true">·</span>
        <RelativeTime
          iso={ticket.updatedAtIso}
          relative={ticket.updatedAt}
          absolute={absolute(ticket.updatedAtIso)}
        />
        <div className="ink:ml-auto ink:flex ink:items-center ink:gap-2">
          <Button variant="outline" size="xs">
            <UserRound className="ink:size-3.5" aria-hidden="true" />
            Assign to me
          </Button>
          <Button variant="outline" size="xs">
            More
          </Button>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------- Conversation ------------------------------- */

function Attachment({ message }: { message: Message }) {
  if (!message.attachment) return null;

  return (
    <div className="ink:mt-3 ink:inline-flex ink:max-w-full ink:items-center ink:gap-2 ink:rounded-control ink:border ink:border-line ink:px-2.5 ink:py-1.5">
      <FileText
        className="ink:size-3.5 ink:shrink-0 ink:text-muted"
        aria-hidden="true"
      />
      <span className="ink:min-w-0 ink:truncate ink:text-small ink:font-medium ink:text-ink">
        {message.attachment.name}
      </span>
      <span className="ink:shrink-0 ink:text-[0.6875rem] ink:text-muted">
        {message.attachment.size}
      </span>
      <IconButton
        label={`Download ${message.attachment.name}`}
        size="xs"
        variant="ghost"
      >
        <Download className="ink:size-3.5" aria-hidden="true" />
      </IconButton>
    </div>
  );
}

export function MessageCard({
  message,
  index,
}: {
  message: Message;
  index?: number;
}) {
  const author = personById[message.authorId];

  return (
    <article
      className={clsx(
        "ink:flex ink:gap-3 ink:py-4",
        index && index > 0 && "ink:border-t ink:border-line",
      )}
    >
      <Avatar
        initials={author.initials}
        name={author.name}
        size="sm"
        decorative
      />
      <div className="ink:min-w-0 ink:flex-1">
        <div className="ink:flex ink:flex-wrap ink:items-baseline ink:gap-x-2 ink:gap-y-1">
          <span className="ink:text-body ink:font-semibold ink:text-ink">
            {author.name}
          </span>
          <span className="ink-micro ink:text-muted">
            {ROLE_LABELS[author.role]}
          </span>
          <RelativeTime
            iso={message.atIso}
            relative={message.at}
            absolute={absolute(message.atIso)}
            className="ink:ml-auto"
          />
        </div>
        <p className="ink:mt-1.5 ink:text-body ink:whitespace-pre-line ink:text-ink-2">
          {message.body}
        </p>
        <Attachment message={message} />
      </div>
    </article>
  );
}

export function InternalNote({ message }: { message: Message }) {
  const author = personById[message.authorId];

  return (
    <section
      aria-label="Internal note, visible to staff only"
      className="ink:my-3 ink:rounded-control ink:border ink:border-dashed ink:border-control ink:bg-paper ink:p-3"
    >
      <div className="ink:mb-2 ink:flex ink:flex-wrap ink:items-center ink:gap-2">
        <Lock className="ink:size-3 ink:text-muted" aria-hidden="true" />
        <span className="ink-micro ink:text-muted">Internal note</span>
        <span className="ink:text-[0.6875rem] ink:text-muted">
          Staff only — never shown to the customer
        </span>
        <RelativeTime
          iso={message.atIso}
          relative={message.at}
          absolute={absolute(message.atIso)}
          className="ink:ml-auto"
        />
      </div>
      <div className="ink:flex ink:gap-3">
        <Avatar
          initials={author.initials}
          name={author.name}
          size="sm"
          decorative
        />
        <div className="ink:min-w-0">
          <span className="ink:text-body ink:font-semibold ink:text-ink">
            {author.name}
          </span>
          <p className="ink:mt-1 ink:text-body ink:text-ink-2">
            {message.body}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Conversation({
  messages = conversation,
}: {
  messages?: Message[];
}) {
  return (
    <div className="ink:flex ink:flex-col">
      {messages.map((message, index) =>
        message.kind === "internal" ? (
          <InternalNote key={message.id} message={message} />
        ) : (
          <MessageCard key={message.id} message={message} index={index} />
        ),
      )}
    </div>
  );
}

/* --------------------------------- Composer -------------------------------- */

export function Composer({
  customer = false,
  resolvedWarning = false,
  idPrefix = "staff",
}: {
  customer?: boolean;
  resolvedWarning?: boolean;
  idPrefix?: string;
}) {
  const textareaId = `${idPrefix}-reply`;
  const noteId = `${idPrefix}-internal-note`;

  return (
    <div className="ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      {resolvedWarning ? (
        <p className="ink:flex ink:items-start ink:gap-2 ink:border-b ink:border-line ink:px-3 ink:py-2 ink:text-small ink:text-ink-2">
          <CircleAlert
            className="ink:mt-0.5 ink:size-3.5 ink:shrink-0"
            aria-hidden="true"
          />
          Replying to this resolved request will reopen it.
        </p>
      ) : null}
      <div className="ink:p-3">
        <label htmlFor={textareaId} className="ink:sr-only">
          {customer ? "Reply to Northwind Supply" : "Reply to the customer"}
        </label>
        <Textarea
          id={textareaId}
          placeholder={
            customer
              ? "Write a reply to Northwind Supply…"
              : "Reply to Elena Fischer…"
          }
        />
        <div className="ink:mt-2 ink:flex ink:flex-wrap ink:items-center ink:gap-2">
          <IconButton label="Attach a file" size="xs" variant="ghost">
            <Paperclip className="ink:size-4" aria-hidden="true" />
          </IconButton>
          {!customer ? <Checkbox id={noteId} label="Internal note" /> : null}
          <span className="ink:ml-auto ink:hidden ink:items-center ink:gap-1 ink:text-[0.6875rem] ink:text-muted ink:sm:flex">
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd>
            to send
          </span>
          <Button size="sm">
            <Send className="ink:size-3.5" aria-hidden="true" />
            Send reply
          </Button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- Context rail ------------------------------ */

function RailSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="ink:border-t ink:border-line ink:px-4 ink:py-3 ink:first:border-t-0">
      <p className="ink-micro ink:mb-2 ink:text-muted">{label}</p>
      {children}
    </div>
  );
}

export function ContextRail({ ticket = tickets[0] }: { ticket?: Ticket }) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;
  const requester = personById[ticket.requesterId];

  return (
    <aside
      aria-label="Ticket context"
      className="ink:rounded-panel ink:border ink:border-line ink:bg-paper"
    >
      <RailSection label="Assignee">
        {assignee ? (
          <div className="ink:flex ink:items-center ink:gap-2">
            <Avatar
              initials={assignee.initials}
              name={assignee.name}
              size="sm"
              decorative
            />
            <div className="ink:min-w-0">
              <p className="ink:truncate ink:text-body ink:font-medium">
                {assignee.name}
              </p>
              <p className="ink:text-[0.6875rem] ink:text-muted">
                {assignee.jobTitle}
              </p>
            </div>
            <Button variant="link" size="xs" className="ink:ml-auto">
              Change
            </Button>
          </div>
        ) : (
          <p className="ink:text-body ink:text-muted">Unassigned</p>
        )}
      </RailSection>

      <RailSection label="Priority">
        <PriorityIndicator priority={ticket.priority} />
      </RailSection>

      <RailSection label="Status">
        <StatusBadge status={ticket.status} />
        <p className="ink:mt-2 ink:text-[0.6875rem] ink:text-muted">
          Reopen is available to staff at any time.
        </p>
      </RailSection>

      <RailSection label="Requester">
        <div className="ink:flex ink:items-center ink:gap-2">
          <Avatar
            initials={requester.initials}
            name={requester.name}
            size="sm"
            decorative
          />
          <div className="ink:min-w-0">
            <p className="ink:truncate ink:text-body ink:font-medium">
              {requester.name}
            </p>
            <p className="ink:truncate ink:text-[0.6875rem] ink:text-muted">
              {requester.email}
            </p>
          </div>
        </div>
      </RailSection>

      <RailSection label="Attachments">
        <div className="ink:flex ink:items-center ink:gap-2">
          <FileText
            className="ink:size-3.5 ink:text-muted"
            aria-hidden="true"
          />
          <span className="ink:min-w-0 ink:flex-1 ink:truncate ink:text-small">
            export-settings.pdf
          </span>
          <span className="ink:text-[0.6875rem] ink:text-muted">184 KB</span>
        </div>
      </RailSection>

      <RailSection label="Ticket history">
        <ol className="ink:flex ink:flex-col ink:gap-2">
          <li className="ink:flex ink:gap-2 ink:text-small">
            <span className="ink:mt-1.5 ink:size-1 ink:shrink-0 ink:rounded-tag ink:bg-ink" />
            <span className="ink:min-w-0 ink:flex-1 ink:text-ink-2">
              Created by Elena Fischer
            </span>
            <span className="ink:shrink-0 ink:text-[0.6875rem] ink:text-muted">
              Today, 09:12
            </span>
          </li>
          <li className="ink:flex ink:gap-2 ink:text-small">
            <span className="ink:mt-1.5 ink:size-1 ink:shrink-0 ink:rounded-tag ink:bg-ink" />
            <span className="ink:min-w-0 ink:flex-1 ink:text-ink-2">
              Priya Nair replied publicly
            </span>
            <span className="ink:shrink-0 ink:text-[0.6875rem] ink:text-muted">
              Today, 09:41
            </span>
          </li>
          <li className="ink:flex ink:gap-2 ink:text-small">
            <span className="ink:mt-1.5 ink:size-1 ink:shrink-0 ink:rounded-tag ink:bg-ink" />
            <span className="ink:min-w-0 ink:flex-1 ink:text-ink-2">
              Daniel Reyes added an internal note
            </span>
            <span className="ink:shrink-0 ink:text-[0.6875rem] ink:text-muted">
              Today, 09:55
            </span>
          </li>
          <li className="ink:flex ink:gap-2 ink:text-small">
            <span className="ink:mt-1.5 ink:size-1 ink:shrink-0 ink:rounded-tag ink:bg-ink" />
            <span className="ink:min-w-0 ink:flex-1 ink:text-ink-2">
              Status remains open
            </span>
          </li>
        </ol>
      </RailSection>
    </aside>
  );
}

/* The rail as a summary above the thread on a phone. */
export function ContextSummary({ ticket = tickets[0] }: { ticket?: Ticket }) {
  const assignee = ticket.assigneeId ? personById[ticket.assigneeId] : null;
  const requester = personById[ticket.requesterId];

  return (
    <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <div className="ink:grid ink:grid-cols-2 ink:divide-x ink:divide-line">
        <div className="ink:p-3">
          <p className="ink-micro ink:mb-1.5 ink:text-muted">Assignee</p>
          <div className="ink:flex ink:min-w-0 ink:items-center ink:gap-2">
            {assignee ? (
              <>
                <Avatar
                  initials={assignee.initials}
                  name={assignee.name}
                  size="xs"
                  decorative
                />
                <span className="ink:truncate ink:text-small ink:font-medium">
                  {assignee.name}
                </span>
              </>
            ) : (
              <span className="ink:text-small ink:text-muted">Unassigned</span>
            )}
          </div>
        </div>
        <div className="ink:p-3">
          <p className="ink-micro ink:mb-1.5 ink:text-muted">Priority</p>
          <PriorityIndicator priority={ticket.priority} />
        </div>
      </div>
      <div className="ink:grid ink:grid-cols-2 ink:divide-x ink:divide-line ink:border-t ink:border-line">
        <div className="ink:p-3">
          <p className="ink-micro ink:mb-1.5 ink:text-muted">Status</p>
          <StatusBadge status={ticket.status} />
        </div>
        <div className="ink:p-3">
          <p className="ink-micro ink:mb-1.5 ink:text-muted">Requester</p>
          <div className="ink:flex ink:min-w-0 ink:items-center ink:gap-2">
            <Avatar
              initials={requester.initials}
              name={requester.name}
              size="xs"
              decorative
            />
            <span className="ink:truncate ink:text-small ink:font-medium">
              {requester.name}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* A quiet action link used in several specimens. */
export function QuietLink({
  children,
  href = "#composition",
}: {
  children: ReactNode;
  href?: string;
}) {
  return (
    <a
      href={href}
      className="ink:inline-flex ink:items-center ink:gap-1 ink:rounded-[3px] ink:text-small ink:font-medium ink:underline ink:decoration-control ink:underline-offset-4 ink:hover:decoration-ink"
    >
      {children}
      <ArrowUpRight className="ink:size-3" aria-hidden="true" />
    </a>
  );
}
