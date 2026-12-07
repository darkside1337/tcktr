import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Menu,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  conversationTicketKey,
  personById,
  tickets,
} from "../../_shared/content";
import { Avatar, Button, IconButton, Input } from "./primitives";
import {
  Composer,
  ContextRail,
  Conversation,
  FilterBar,
  Pagination,
  QueueTable,
  StaffSidebar,
  StaffTopbar,
  StatusBadge,
  TicketHeader,
} from "./product";

const focusTicket =
  tickets.find((ticket) => ticket.key === conversationTicketKey) ?? tickets[0];

/* ---------------------------------------------------------------------------
 * Staff shell
 * ------------------------------------------------------------------------- */

export function StaffShell({
  title,
  active = "Queues",
  children,
}: {
  title: string;
  active?: string;
  children: ReactNode;
}) {
  return (
    <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-fog">
      <div className="atlas:grid atlas:grid-cols-1 atlas:lg:grid-cols-[200px_minmax(0,1fr)]">
        <div className="atlas:hidden atlas:lg:block">
          <StaffSidebar
            active={active}
            label={`Staff sections, ${title} view`}
          />
        </div>
        <div className="atlas:min-w-0">
          <StaffTopbar title={title} />
          <div className="atlas:p-4 atlas:sm:p-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function StaffQueueComposition() {
  return (
    <StaffShell title="Queues">
      <div className="atlas:flex atlas:flex-wrap atlas:items-end atlas:justify-between atlas:gap-3">
        <div>
          <h3 className="atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink">
            Queues
          </h3>
          <p className="atlas:mt-1 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Northwind Supply · {tickets.length} tickets · 2 unread
          </p>
        </div>
        <div className="atlas:flex atlas:items-center atlas:gap-2">
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Updated 1 minute ago
          </span>
          <IconButton label="Refresh queue">
            <RefreshCw
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
        </div>
      </div>
      <div className="atlas:mt-4">
        <FilterBar active={false} count={tickets.length} />
      </div>
      <div className="atlas:mt-4">
        <QueueTable rows={tickets.slice(0, 9)} anchorPrefix="staff" />
      </div>
      <div className="atlas:mt-3">
        <Pagination
          from={1}
          to={9}
          totalPages={2}
          label="Queue pages, staff shell"
        />
      </div>
    </StaffShell>
  );
}

export function StaffTicketComposition() {
  return (
    <StaffShell title="TCK-1042">
      <TicketHeader ticket={focusTicket} />
      <div className="atlas:mt-5 atlas:grid atlas:grid-cols-1 atlas:gap-4 atlas:xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="atlas:min-w-0 atlas:space-y-4">
          <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
            <Conversation />
          </div>
          <Composer id="composer-ticket" />
        </div>
        <ContextRail
          ticket={focusTicket}
          label="Ticket context, staff detail"
        />
      </div>
    </StaffShell>
  );
}

/* ---------------------------------------------------------------------------
 * Customer shell — deliberately not the staff shell
 * ------------------------------------------------------------------------- */

export function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <div className="atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-fog">
      <div className="atlas:border-b atlas:border-silver atlas:bg-snow">
        <div className="atlas:mx-auto atlas:flex atlas:max-w-[840px] atlas:flex-wrap atlas:items-center atlas:justify-between atlas:gap-3 atlas:px-4 atlas:py-3">
          <div className="atlas:min-w-0">
            <p className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
              Northwind Supply
            </p>
            <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
              Customer support
            </p>
          </div>
          <div className="atlas:flex atlas:items-center atlas:gap-1.5">
            <Button size="sm">
              <Plus
                aria-hidden="true"
                strokeWidth={1.5}
                className="atlas:size-3.5"
              />
              New request
            </Button>
            <span className="atlas:relative">
              <IconButton label="Notifications, 1 unread">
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
            <Avatar initials="EF" size="sm" />
          </div>
        </div>
      </div>
      <div className="atlas:mx-auto atlas:max-w-[840px] atlas:px-4 atlas:py-8 atlas:sm:px-6">
        {children}
      </div>
    </div>
  );
}

const elenaTickets = tickets.filter((ticket) => ticket.requesterId === "elena");

export function CustomerListComposition() {
  return (
    <CustomerShell>
      <div className="atlas:flex atlas:flex-wrap atlas:items-end atlas:justify-between atlas:gap-2">
        <div>
          <h3 className="atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink">
            Your requests
          </h3>
          <p className="atlas:mt-1 atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Field &amp; Co. · {elenaTickets.length} requests
          </p>
        </div>
        <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          Newest first
        </span>
      </div>
      <div className="atlas:mt-4 atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
        <ul className="atlas:divide-y atlas:divide-silver">
          {elenaTickets.map((ticket) => (
            <li key={ticket.key}>
              <a
                href="#customer"
                className="atlas-focus-inset atlas:flex atlas:items-center atlas:justify-between atlas:gap-3 atlas:rounded-inline atlas:px-4 atlas:py-3 atlas:transition-colors atlas:duration-150 atlas:hover:bg-fog"
              >
                <span className="atlas:min-w-0">
                  <span className="atlas:block atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
                    {ticket.key}
                  </span>
                  <span className="atlas:block atlas:text-body atlas:leading-body-tight atlas:text-ink">
                    {ticket.subject}
                  </span>
                  <span className="atlas:mt-1 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-2">
                    <StatusBadge status={ticket.status} />
                    <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
                      Updated {ticket.updatedAt}
                    </span>
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="atlas:size-4 atlas:shrink-0 atlas:text-smoke"
                />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </CustomerShell>
  );
}

export function CustomerTicketComposition() {
  const ticket = focusTicket;
  const requester = personById[ticket.requesterId];

  return (
    <CustomerShell>
      <a
        href="#customer"
        className="atlas-focus atlas:inline-flex atlas:items-center atlas:gap-1.5 atlas:rounded-inline atlas:text-caption atlas:leading-caption atlas:text-smoke atlas:hover:text-cobalt"
      >
        <ArrowLeft
          aria-hidden="true"
          strokeWidth={1.5}
          className="atlas:size-3.5"
        />
        All requests
      </a>
      <header className="atlas:mt-4">
        <p className="atlas:text-caption atlas:leading-caption atlas:tabular-nums atlas:text-smoke">
          Request {ticket.key}
        </p>
        <h3 className="atlas:mt-1 atlas:max-w-[34ch] atlas:text-heading atlas:leading-heading atlas:font-semibold atlas:text-ink">
          {ticket.subject}
        </h3>
        <div className="atlas:mt-3 atlas:flex atlas:flex-wrap atlas:items-center atlas:gap-3">
          <StatusBadge status={ticket.status} />
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            Opened by {requester.name} · last reply {ticket.updatedAt}
          </span>
        </div>
      </header>
      <div className="atlas:mt-5 atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
        <Conversation publicOnly />
      </div>
      <div className="atlas:mt-4">
        <Composer audience="customer" id="composer-customer" />
      </div>
    </CustomerShell>
  );
}

/* ---------------------------------------------------------------------------
 * Narrow composition
 * ------------------------------------------------------------------------- */

export function NarrowQueueComposition() {
  return (
    <div className="atlas:mx-auto atlas:w-full atlas:max-w-[390px] atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow">
      <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-2 atlas:border-b atlas:border-silver atlas:bg-snow atlas:px-3 atlas:py-2.5">
        <div className="atlas:flex atlas:items-center atlas:gap-1">
          <IconButton label="Open navigation">
            <Menu
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
          <span className="atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
            Queues
          </span>
        </div>
        <div className="atlas:flex atlas:items-center atlas:gap-1">
          <IconButton label="Notifications, 2 unread">
            <Bell
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-4"
            />
          </IconButton>
          <Avatar initials="MO" size="sm" />
        </div>
      </div>
      <div className="atlas:border-b atlas:border-silver atlas:bg-fog atlas:p-2.5">
        <div className="atlas:relative">
          <Search
            aria-hidden="true"
            strokeWidth={1.5}
            className="atlas:pointer-events-none atlas:absolute atlas:top-1/2 atlas:left-3 atlas:size-4 atlas:-translate-y-1/2 atlas:text-smoke"
          />
          <Input
            type="search"
            placeholder="Search tickets"
            aria-label="Search tickets"
            className="atlas:bg-snow atlas:pl-9"
          />
        </div>
        <div className="atlas:mt-2 atlas:flex atlas:items-center atlas:justify-between atlas:gap-2">
          <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
            14 tickets
          </span>
          <button
            type="button"
            className="atlas-focus atlas:inline-flex atlas:min-h-8 atlas:items-center atlas:gap-1.5 atlas:rounded-pill atlas:border atlas:border-line atlas:bg-snow atlas:px-3 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink"
          >
            <SlidersHorizontal
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5"
            />
            Filter and sort
          </button>
        </div>
      </div>
      <div className="atlas-scroll-thin atlas:max-h-[420px] atlas:overflow-y-auto">
        <QueueTable
          rows={tickets.slice(0, 5)}
          caption="Queue on a 390px viewport"
        />
      </div>
      <div className="atlas:flex atlas:items-center atlas:justify-between atlas:gap-2 atlas:border-t atlas:border-silver atlas:bg-fog atlas:px-3 atlas:py-2">
        <span className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          1–5 of 14
        </span>
        <div className="atlas:flex atlas:items-center atlas:gap-1">
          <Button variant="ghost" size="sm" disabled aria-label="Previous page">
            <ArrowLeft
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5"
            />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Next page">
            <ChevronRight
              aria-hidden="true"
              strokeWidth={1.5}
              className="atlas:size-3.5"
            />
          </Button>
        </div>
      </div>
    </div>
  );
}
