import { clsx } from "cn";
import {
  ArrowLeft,
  Bell,
  ChevronDown,
  Inbox,
  LayoutDashboard,
  ListFilter,
  Mail,
  Menu,
  Plus,
  ScrollText,
  Search,
  Settings,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { conversation, organisation, tickets } from "../../_shared/content";
import type { TicketStatus } from "../../_shared/content";
import {
  Composer,
  ContextRail,
  ContextSummary,
  Conversation,
  FilterBar,
  Pagination,
  QueueList,
  QueueRow,
  QueueTable,
  TicketHeader,
} from "./product";
import { StatusBadge } from "./status";
import { Avatar, Button, IconButton, Input, Kbd } from "./ui";

const CUSTOMER_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Waiting for you",
  resolved: "Resolved",
  closed: "Closed",
};

const openCount = tickets.filter((ticket) => ticket.status === "open").length;

const staffNav: Array<{ label: string; icon: LucideIcon; active?: boolean }> = [
  { label: "Inbox", icon: Inbox, active: true },
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Members", icon: Users },
  { label: "Invitations", icon: Mail },
  { label: "Audit log", icon: ScrollText },
  { label: "Settings", icon: Settings },
];

function Monogram({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        "ink:flex ink:size-7 ink:shrink-0 ink:items-center ink:justify-center ink:rounded-control ink:border ink:border-ink ink:text-[0.625rem] ink:font-bold ink:tracking-[0.04em]",
        className,
      )}
    >
      NS
    </span>
  );
}

function StaffSidebar() {
  return (
    <div className="ink:hidden ink:w-[13.25rem] ink:shrink-0 ink:flex-col ink:border-r ink:border-line ink:bg-paper ink:md:flex">
      <div className="ink:flex ink:items-center ink:gap-2 ink:border-b ink:border-line ink:px-3 ink:py-3">
        <Monogram />
        <div className="ink:min-w-0 ink:flex-1">
          <p className="ink:truncate ink:text-body ink:font-semibold">
            {organisation.name}
          </p>
          <p className="ink:text-[0.625rem] ink:text-muted">
            {organisation.plan} · Owner
          </p>
        </div>
        <ChevronDown
          className="ink:size-3.5 ink:text-muted"
          aria-hidden="true"
        />
      </div>
      <nav
        aria-label="Staff sections"
        className="ink:flex ink:flex-1 ink:flex-col ink:gap-0.5 ink:p-2"
      >
        {staffNav.map((item) => {
          const Icon = item.icon;
          return (
            <a
              key={item.label}
              href="#composition"
              aria-current={item.active ? "page" : undefined}
              className={clsx(
                "ink-transition ink:flex ink:h-8 ink:items-center ink:gap-2 ink:rounded-control ink:px-2 ink:text-body",
                item.active
                  ? "ink:bg-ink ink:font-medium ink:text-paper"
                  : "ink:text-ink-2 ink:hover:bg-wash ink:hover:text-ink",
              )}
            >
              <Icon className="ink:size-4 ink:shrink-0" aria-hidden="true" />
              <span className="ink:truncate">{item.label}</span>
              {item.active ? (
                <span className="ink-num ink:ml-auto ink:text-[0.625rem] ink:font-medium ink:text-paper">
                  {tickets.length}
                </span>
              ) : null}
            </a>
          );
        })}
      </nav>
      <div className="ink:border-t ink:border-line ink:p-2">
        <div className="ink:flex ink:items-center ink:gap-2 ink:rounded-control ink:px-2 ink:py-1.5">
          <Avatar initials="MO" name="Maya Okonkwo" size="sm" decorative />
          <div className="ink:min-w-0 ink:flex-1">
            <p className="ink:truncate ink:text-small ink:font-medium">
              Maya Okonkwo
            </p>
            <p className="ink:text-[0.625rem] ink:text-muted">Owner</p>
          </div>
          <Settings
            className="ink:size-3.5 ink:text-muted"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}

function StaffHeader() {
  return (
    <header className="ink:flex ink:h-12 ink:items-center ink:gap-2 ink:border-b ink:border-line ink:bg-paper ink:px-3 ink:sm:px-4">
      <IconButton
        label="Open navigation"
        size="sm"
        variant="ghost"
        className="ink:md:hidden"
      >
        <Menu className="ink:size-4" aria-hidden="true" />
      </IconButton>
      <span className="ink:flex ink:items-center ink:gap-1.5 ink:text-small ink:text-muted">
        <span className="ink:hidden ink:sm:inline">northwind-supply</span>
        <span aria-hidden="true" className="ink:hidden ink:sm:inline">
          /
        </span>
        <span className="ink:font-medium ink:text-ink">Inbox</span>
      </span>
      <span className="ink:ml-auto ink:hidden ink:items-center ink:gap-2 ink:lg:flex">
        <span className="ink:w-52">
          <Input
            aria-label="Search tickets"
            placeholder="Search tickets"
            leadingIcon={<Search className="ink:size-3.5" />}
          />
        </span>
        <Kbd>/</Kbd>
      </span>
      <IconButton
        label="Notifications, 2 unread"
        size="sm"
        variant="ghost"
        className="ink:relative ink:ml-auto ink:lg:ml-0"
      >
        <Bell className="ink:size-4" aria-hidden="true" />
        <span className="ink:absolute ink:top-1.5 ink:right-1.5 ink:size-1.5 ink:rounded-tag ink:border ink:border-paper ink:bg-ink" />
      </IconButton>
      <Avatar initials="MO" name="Maya Okonkwo" size="sm" decorative />
    </header>
  );
}

export function StaffShell() {
  const rows = tickets.slice(0, 6);

  return (
    <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <div className="ink:flex ink:min-h-[34rem]">
        <StaffSidebar />
        <div className="ink:flex ink:min-w-0 ink:flex-1 ink:flex-col">
          <StaffHeader />
          <div className="ink:min-w-0 ink:flex-1 ink:p-3 ink:sm:p-4">
            <div className="ink:mb-3 ink:flex ink:flex-wrap ink:items-end ink:justify-between ink:gap-2">
              <div>
                <h4 className="ink:text-title ink:text-ink">Inbox</h4>
                <p className="ink:text-small ink:text-muted">
                  {openCount} open · {tickets.length} tickets in Northwind
                  Supply
                </p>
              </div>
              <Button variant="outline" size="xs">
                Assigned to me
              </Button>
            </div>
            <div className="ink:mb-3">
              <FilterBar count={tickets.length} showChips={false} />
            </div>
            <div className="ink:hidden ink:lg:block">
              <QueueTable rows={rows} />
            </div>
            <div className="ink:lg:hidden">
              <QueueList rows={rows} />
            </div>
            <div className="ink:mt-3">
              <Pagination />
            </div>
          </div>
        </div>
      </div>
      <div className="ink:flex ink:items-center ink:justify-between ink:gap-2 ink:border-t ink:border-line ink:px-3 ink:py-1.5">
        <span className="ink:text-[0.625rem] ink:text-muted">
          Staff shell · persistent sidebar, global header, queue
        </span>
        <span className="ink:text-[0.625rem] ink:text-muted">
          P-08 · Owner, Admin, Agent
        </span>
      </div>
    </div>
  );
}

export function StaffTicketDetail() {
  return (
    <div
      id="ticket-detail"
      className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper"
    >
      <div className="ink:p-3 ink:sm:p-4">
        <TicketHeader />
      </div>
      <div className="ink:grid ink:grid-cols-1 ink:lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="ink:order-2 ink:min-w-0 ink:border-t ink:border-line ink:p-3 ink:sm:p-4 ink:lg:order-1 ink:lg:border-t-0">
          <h4 className="ink-micro ink:mb-1 ink:text-muted">Conversation</h4>
          <Conversation />
          <div className="ink:mt-4">
            <Composer idPrefix="composition" />
          </div>
        </div>
        <div className="ink:order-1 ink:border-t ink:border-line ink:p-3 ink:sm:p-4 ink:lg:order-2 ink:lg:border-t-0 ink:lg:border-l">
          <div className="ink:lg:sticky ink:lg:top-4">
            <div className="ink:lg:hidden">
              <ContextSummary />
              <p className="ink:mt-2 ink:text-[0.625rem] ink:text-muted">
                Summary above the thread; attachments and history stay in the
                ticket at desktop width.
              </p>
            </div>
            <div className="ink:hidden ink:lg:block">
              <ContextRail />
            </div>
          </div>
        </div>
      </div>
      <div className="ink:flex ink:items-center ink:justify-between ink:gap-2 ink:border-t ink:border-line ink:px-3 ink:py-1.5">
        <span className="ink:text-[0.625rem] ink:text-muted">
          Ticket detail · header, conversation, composer, context rail
        </span>
        <span className="ink:text-[0.625rem] ink:text-muted">P-10 · Open</span>
      </div>
    </div>
  );
}

/* ------------------------------- Customer shell ----------------------------- */

const customerTickets = tickets.filter(
  (ticket) => ticket.requesterId === "elena",
);

function CustomerTopBar() {
  return (
    <header className="ink:border-b ink:border-line ink:bg-paper">
      <div className="ink:mx-auto ink:flex ink:max-w-[44rem] ink:flex-wrap ink:items-center ink:gap-x-3 ink:gap-y-2 ink:px-4 ink:py-3">
        <Monogram />
        <span className="ink:text-body ink:font-semibold">
          {organisation.name}
        </span>
        <nav aria-label="Your requests" className="ink:ml-2">
          <a
            href="#customer"
            className="ink:rounded-[3px] ink:text-body ink:font-medium ink:text-ink ink:underline ink:decoration-control ink:underline-offset-4"
          >
            Your requests
          </a>
        </nav>
        <Button size="sm" className="ink:ml-auto">
          <Plus className="ink:size-3.5" aria-hidden="true" />
          New request
        </Button>
        <IconButton label="Notifications, 1 unread" size="sm" variant="ghost">
          <Bell className="ink:size-4" aria-hidden="true" />
        </IconButton>
        <Avatar initials="EF" name="Elena Fischer" size="sm" decorative />
      </div>
    </header>
  );
}

export function CustomerShell() {
  return (
    <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <CustomerTopBar />
      <div className="ink:mx-auto ink:max-w-[44rem] ink:px-4 ink:py-6 ink:sm:py-8">
        <h4 className="ink-display ink:text-ink">Your requests</h4>
        <p className="ink:mt-1 ink:text-body ink:text-muted">
          One calm column. No queue, no priority, no assignee, no other
          customers.
        </p>
        <ul className="ink:mt-5 ink:divide-y ink:divide-line ink:rounded-panel ink:border ink:border-line">
          {customerTickets.slice(0, 4).map((ticket) => (
            <li key={ticket.key}>
              <a
                href="#customer-detail"
                data-focus-inset
                className="ink-transition ink:flex ink:flex-col ink:gap-1 ink:px-3 ink:py-3 ink:hover:bg-wash ink:sm:flex-row ink:sm:items-center ink:sm:gap-3"
              >
                <span className="ink:flex ink:min-w-0 ink:flex-1 ink:flex-col ink:gap-0.5">
                  <span className="ink:flex ink:items-center ink:gap-2">
                    <span className="ink-num ink:text-[0.625rem] ink:font-medium ink:text-muted">
                      {ticket.key}
                    </span>
                    <StatusBadge
                      status={ticket.status}
                      label={CUSTOMER_STATUS_LABELS[ticket.status]}
                    />
                  </span>
                  <span className="ink:truncate ink:text-body ink:font-medium ink:text-ink">
                    {ticket.subject}
                  </span>
                </span>
                <span className="ink:shrink-0 ink:text-small ink:text-muted">
                  {ticket.updatedAt}
                </span>
              </a>
            </li>
          ))}
        </ul>
        <p className="ink:mt-3 ink:text-small ink:text-muted">
          A closed request still opens; it simply has no composer.
        </p>
      </div>
      <div className="ink:border-t ink:border-line ink:px-4 ink:py-2">
        <span className="ink:text-[0.625rem] ink:text-muted">
          Customer shell · one top bar, one column · P-09
        </span>
      </div>
    </div>
  );
}

export function CustomerTicketDetail() {
  const ticket = tickets[0];

  return (
    <div
      id="customer-detail"
      className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper"
    >
      <CustomerTopBar />
      <div className="ink:mx-auto ink:max-w-[44rem] ink:px-4 ink:py-6 ink:sm:py-8">
        <a
          href="#customer"
          className="ink:inline-flex ink:items-center ink:gap-1 ink:rounded-[3px] ink:text-small ink:font-medium ink:underline ink:decoration-control ink:underline-offset-4"
        >
          <ArrowLeft className="ink:size-3" aria-hidden="true" />
          Your requests
        </a>
        <div className="ink:mt-3 ink:flex ink:flex-col ink:gap-2">
          <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
            <span className="ink-num ink:text-small ink:text-muted">
              {ticket.key}
            </span>
            <StatusBadge
              status={ticket.status}
              label={CUSTOMER_STATUS_LABELS[ticket.status]}
            />
            <span className="ink:text-small ink:text-muted">
              Updated {ticket.updatedAt}
            </span>
          </div>
          <h4 className="ink:text-[1.5rem] ink:leading-[1.25] ink:font-semibold ink:tracking-[-0.02em]">
            {ticket.subject}
          </h4>
          <p className="ink:text-body ink:text-muted">
            We will email you when the team replies. You can reply while the
            request is open, in progress, waiting or resolved.
          </p>
        </div>
        <div className="ink:mt-6 ink:border-t ink:border-line">
          <Conversation
            messages={[
              {
                id: "c1",
                authorId: "elena",
                kind: "public",
                body: conversation[0].body,
                at: conversation[0].at,
                atIso: conversation[0].atIso,
              },
              {
                id: "c2",
                authorId: "priya",
                kind: "public",
                body: conversation[1].body,
                at: conversation[1].at,
                atIso: conversation[1].atIso,
              },
              {
                id: "c3",
                authorId: "elena",
                kind: "public",
                body: conversation[4].body,
                at: conversation[4].at,
                atIso: conversation[4].atIso,
                attachment: conversation[4].attachment,
              },
              {
                id: "c4",
                authorId: "priya",
                kind: "public",
                body: conversation[5].body,
                at: conversation[5].at,
                atIso: conversation[5].atIso,
              },
            ]}
          />
        </div>
        <div className="ink:mt-2">
          <Composer customer idPrefix="customer" />
        </div>
      </div>
      <div className="ink:border-t ink:border-line ink:px-4 ink:py-2">
        <span className="ink:text-[0.625rem] ink:text-muted">
          Customer detail · public messages only, no staff vocabulary · P-11
        </span>
      </div>
    </div>
  );
}

/* --------------------------------- Narrow shell ----------------------------- */

export function NarrowStaff() {
  return (
    <div className="ink:w-[390px] ink:max-w-full ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <div className="ink:flex ink:h-12 ink:items-center ink:gap-2 ink:border-b ink:border-line ink:px-2">
        <IconButton label="Open navigation" size="sm" variant="ghost">
          <Menu className="ink:size-4" aria-hidden="true" />
        </IconButton>
        <Monogram />
        <span className="ink:min-w-0 ink:flex-1 ink:truncate ink:text-small ink:font-semibold">
          {organisation.name}
        </span>
        <IconButton label="Notifications, 2 unread" size="sm" variant="ghost">
          <Bell className="ink:size-4" aria-hidden="true" />
        </IconButton>
        <Avatar initials="MO" name="Maya Okonkwo" size="sm" decorative />
      </div>
      <div className="ink:p-3">
        <div className="ink:mb-2 ink:flex ink:items-end ink:justify-between ink:gap-2">
          <div>
            <h4 className="ink:text-[1.125rem] ink:leading-6 ink:font-semibold">
              Inbox
            </h4>
            <p className="ink:text-small ink:text-muted">{openCount} open</p>
          </div>
          <Button variant="outline" size="xs">
            <ListFilter className="ink:size-3.5" aria-hidden="true" />
            Filters
          </Button>
        </div>
        <div className="ink:overflow-hidden ink:rounded-control ink:border ink:border-line">
          {tickets.slice(0, 4).map((ticket, index) => (
            <QueueRow
              key={ticket.key}
              ticket={ticket}
              className={index === 0 ? "ink:border-t-0" : undefined}
            />
          ))}
        </div>
        <div className="ink:mt-2">
          <Pagination />
        </div>
        <p className="ink:mt-2 ink:text-[0.625rem] ink:text-muted">
          Two-line rows, drawer navigation, filter sheet, composer inline.
        </p>
      </div>
    </div>
  );
}
