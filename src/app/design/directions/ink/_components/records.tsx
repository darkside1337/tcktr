import { clsx } from "cn";
import {
  ArrowRight,
  Bell,
  ChevronDown,
  CircleCheck,
  CircleSlash,
  CircleX,
  Clock,
  Inbox,
  ListFilter,
  Lock,
  Mail,
  SearchX,
  ShieldAlert,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  ROLE_LABELS,
  auditEvents,
  emptyStates,
  invitations,
  members,
  notifications,
} from "../../_shared/content";
import type {
  AuditEvent,
  EmptyStateId,
  Invitation,
  InvitationStatus,
  Member,
  MemberStatus,
  Notification,
  Role,
} from "../../_shared/content";
import { Avatar, Button, IconButton, RelativeTime } from "./ui";

function absolute(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/* ---------------------------------- Members --------------------------------- */

const MEMBER_STATUS: Record<
  MemberStatus,
  { label: string; icon: LucideIcon; weight: "active" | "inactive" }
> = {
  active: { label: "Active", icon: CircleCheck, weight: "active" },
  suspended: { label: "Suspended", icon: Clock, weight: "inactive" },
  removed: { label: "Removed", icon: CircleSlash, weight: "inactive" },
};

function RoleTag({ role }: { role: Role }) {
  return (
    <span className="ink:inline-flex ink:h-5 ink:items-center ink:gap-1 ink:rounded-tag ink:border ink:border-line ink:px-1.5 ink:text-[0.625rem] ink:font-medium ink:tracking-[0.04em] ink:text-ink-2 ink:uppercase">
      {role === "owner" ? (
        <Lock className="ink:size-2.5" aria-hidden="true" />
      ) : null}
      {ROLE_LABELS[role]}
    </span>
  );
}

export function MemberRow({ member }: { member: Member }) {
  const status = MEMBER_STATUS[member.status];
  const StatusIcon = status.icon;

  return (
    <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-x-3 ink:gap-y-2 ink:border-b ink:border-line ink:py-2.5 ink:last:border-0">
      <Avatar
        initials={member.initials}
        name={member.name}
        size="sm"
        decorative
      />
      <div className="ink:min-w-0 ink:flex-1">
        <p className="ink:flex ink:items-center ink:gap-1.5 ink:truncate ink:text-body ink:font-medium ink:text-ink">
          {member.name}
        </p>
        <p className="ink:truncate ink:text-small ink:text-muted">
          {member.email}
        </p>
      </div>
      <div className="ink:flex ink:items-center ink:gap-2">
        <RoleTag role={member.role} />
        <span
          className={clsx(
            "ink:inline-flex ink:h-5 ink:items-center ink:gap-1 ink:text-[0.6875rem]",
            status.weight === "active"
              ? "ink:font-semibold ink:text-ink"
              : "ink:font-medium ink:text-muted",
          )}
        >
          <StatusIcon className="ink:size-3" aria-hidden="true" />
          {status.label}
        </span>
      </div>
      <span className="ink:hidden ink:w-24 ink:text-right ink:text-small ink:text-muted ink:sm:block">
        {member.lastActive}
      </span>
      <div className="ink:ml-auto ink:flex ink:items-center ink:gap-1">
        {member.role === "owner" ? (
          <span className="ink:text-[0.625rem] ink:font-medium ink:tracking-[0.08em] ink:text-muted ink:uppercase">
            Protected
          </span>
        ) : member.status === "suspended" ? (
          <Button variant="outline" size="xs">
            Reactivate
          </Button>
        ) : (
          <Button variant="ghost" size="xs">
            Manage
            <ChevronDown className="ink:size-3" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function MemberList() {
  return (
    <div className="ink:flex ink:flex-col">
      {members.slice(0, 5).map((member) => (
        <MemberRow key={member.id} member={member} />
      ))}
    </div>
  );
}

/* -------------------------------- Invitations ------------------------------- */

const INVITATION_STATUS: Record<
  InvitationStatus,
  { label: string; icon: LucideIcon; weight: "active" | "inactive" }
> = {
  pending: { label: "Pending", icon: Clock, weight: "active" },
  expired: { label: "Expired", icon: CircleSlash, weight: "inactive" },
  revoked: { label: "Revoked", icon: CircleX, weight: "inactive" },
  accepted: { label: "Accepted", icon: CircleCheck, weight: "inactive" },
};

export function InvitationRow({ invitation }: { invitation: Invitation }) {
  const status = INVITATION_STATUS[invitation.status];
  const StatusIcon = status.icon;

  return (
    <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-x-3 ink:gap-y-2 ink:border-b ink:border-line ink:py-3 ink:last:border-0">
      <Mail
        className="ink:size-4 ink:shrink-0 ink:text-muted"
        aria-hidden="true"
      />
      <div className="ink:min-w-0 ink:flex-1">
        <p className="ink:truncate ink:text-body ink:font-medium ink:text-ink">
          {invitation.email}
        </p>
        <p className="ink:text-small ink:text-muted">
          Sent {invitation.sentAt} · expires {invitation.expiresAt}
        </p>
      </div>
      <RoleTag role={invitation.role} />
      <span
        className={clsx(
          "ink:inline-flex ink:h-5 ink:items-center ink:gap-1 ink:text-[0.6875rem]",
          status.weight === "active"
            ? "ink:font-semibold ink:text-ink"
            : "ink:font-medium ink:text-muted",
        )}
      >
        <StatusIcon className="ink:size-3" aria-hidden="true" />
        {status.label}
      </span>
      <div className="ink:ml-auto ink:flex ink:items-center ink:gap-1">
        {invitation.status === "pending" ? (
          <>
            <Button variant="ghost" size="xs">
              Resend
            </Button>
            <Button variant="outline" size="xs">
              Revoke
            </Button>
          </>
        ) : invitation.status === "expired" ? (
          <Button variant="outline" size="xs">
            Send again
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function InvitationList() {
  return (
    <div className="ink:flex ink:flex-col">
      {invitations.map((invitation) => (
        <InvitationRow key={invitation.id} invitation={invitation} />
      ))}
    </div>
  );
}

/* ---------------------------------- Audit ---------------------------------- */

const AUDIT_KIND: Record<
  AuditEvent["kind"],
  { label: string; icon: LucideIcon }
> = {
  invitation: { label: "Invitation", icon: Mail },
  membership: { label: "Membership", icon: UserRound },
  role: { label: "Role", icon: ArrowRight },
  suspension: { label: "Suspension", icon: Lock },
};

export function AuditRow({ event }: { event: AuditEvent }) {
  const kind = AUDIT_KIND[event.kind];
  const KindIcon = kind.icon;

  return (
    <li className="ink:flex ink:flex-wrap ink:items-baseline ink:gap-x-3 ink:gap-y-1 ink:border-b ink:border-line ink:py-2.5 ink:last:border-0">
      <span className="ink:w-24 ink:shrink-0">
        <RelativeTime
          iso={event.atIso}
          relative={event.at}
          absolute={absolute(event.atIso)}
        />
      </span>
      <KindIcon
        className="ink:size-3.5 ink:shrink-0 ink:text-muted"
        aria-hidden="true"
      />
      <span className="ink:min-w-0 ink:flex-1 ink:text-small ink:text-ink-2">
        <span className="ink:font-semibold ink:text-ink">{event.actor}</span>{" "}
        {event.action.toLowerCase()}{" "}
        <span className="ink:font-medium ink:text-ink">{event.target}</span>
      </span>
      <span className="ink:ml-auto ink:text-[0.625rem] ink:font-medium ink:tracking-[0.08em] ink:text-muted ink:uppercase">
        {kind.label}
      </span>
    </li>
  );
}

export function AuditList() {
  return (
    <ol className="ink:flex ink:flex-col">
      {auditEvents.map((event) => (
        <AuditRow key={event.id} event={event} />
      ))}
    </ol>
  );
}

/* ------------------------------- Notifications ------------------------------ */

const NOTIFICATION_KIND: Record<
  Notification["kind"],
  { label: string; icon: LucideIcon }
> = {
  assigned: { label: "Assigned", icon: UserRound },
  reply: { label: "Reply", icon: Mail },
  status: { label: "Status", icon: CircleCheck },
  note: { label: "Note", icon: Lock },
};

export function NotificationPanel() {
  const unread = notifications.filter((item) => item.unread).length;

  return (
    <section
      aria-label={`Notifications, ${unread} unread`}
      className="ink:w-full ink:max-w-[24rem] ink:rounded-panel ink:border ink:border-ink ink:bg-paper ink:shadow-panel"
    >
      <div className="ink:flex ink:items-center ink:gap-2 ink:border-b ink:border-line ink:px-3 ink:py-2.5">
        <Bell className="ink:size-4 ink:text-ink" aria-hidden="true" />
        <h4 className="ink:text-body ink:font-semibold">Notifications</h4>
        <span className="ink-num ink:rounded-tag ink:border ink:border-ink ink:px-1.5 ink:text-[0.625rem] ink:font-semibold ink:text-ink">
          {unread}
        </span>
        <Button variant="link" size="xs" className="ink:ml-auto">
          Mark all read
        </Button>
        <IconButton label="Close notifications" size="xs" variant="ghost">
          <X className="ink:size-3.5" aria-hidden="true" />
        </IconButton>
      </div>
      <ul>
        {notifications.map((item) => {
          const kind = NOTIFICATION_KIND[item.kind];
          const KindIcon = kind.icon;

          return (
            <li
              key={item.id}
              className={clsx(
                "ink:border-t ink:border-line ink:first:border-t-0",
                item.unread && "ink-unread",
              )}
            >
              <a
                href="#ticket-detail"
                data-focus-inset
                className="ink-transition ink:flex ink:gap-2.5 ink:px-3 ink:py-2.5 ink:hover:bg-wash"
              >
                <KindIcon
                  className="ink:mt-0.5 ink:size-3.5 ink:shrink-0 ink:text-muted"
                  aria-hidden="true"
                />
                <span className="ink:min-w-0 ink:flex-1">
                  <span
                    className={clsx(
                      "ink:block ink:truncate ink:text-small",
                      item.unread
                        ? "ink:font-semibold ink:text-ink"
                        : "ink:font-normal ink:text-ink-2",
                    )}
                  >
                    {item.title}
                  </span>
                  <span className="ink:mt-0.5 ink:block ink:truncate ink:text-[0.6875rem] ink:text-muted">
                    {item.detail}
                  </span>
                </span>
                <span className="ink:shrink-0 ink:text-[0.625rem] ink:text-muted">
                  {item.at}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="ink:border-t ink:border-line ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:text-muted">
        Selecting an alert closes the panel and returns focus to the bell.
      </p>
    </section>
  );
}

/* ------------------------------- Confirm dialog ----------------------------- */

export function ConfirmDialog() {
  return (
    <div className="ink:rounded-panel ink:border ink:border-line ink:bg-wash ink:p-4 ink:sm:p-6">
      <div
        role="dialog"
        aria-labelledby="suspend-title"
        aria-describedby="suspend-body"
        className="ink:mx-auto ink:max-w-md ink:rounded-panel ink:border ink:border-ink ink:bg-paper ink:p-4 ink:shadow-panel ink:sm:p-5"
      >
        <div className="ink:flex ink:items-start ink:gap-3">
          <span className="ink:flex ink:size-9 ink:shrink-0 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-ink">
            <TriangleAlert className="ink:size-4" aria-hidden="true" />
          </span>
          <div className="ink:min-w-0">
            <h4
              id="suspend-title"
              className="ink:text-[1rem] ink:leading-6 ink:font-semibold"
            >
              Suspend Ruth Adeyemi?
            </h4>
            <p
              id="suspend-body"
              className="ink:mt-1 ink:text-body ink:text-muted"
            >
              This takes effect immediately. Recoverable by reactivating the
              membership.
            </p>
          </div>
        </div>
        <ul className="ink:mt-4 ink:flex ink:flex-col ink:gap-1.5 ink:border-t ink:border-line ink:pt-3 ink:text-small ink:text-ink-2">
          <li className="ink:flex ink:gap-2">
            <span aria-hidden="true" className="ink:text-muted">
              —
            </span>
            Ruth loses access to Northwind Supply immediately.
          </li>
          <li className="ink:flex ink:gap-2">
            <span aria-hidden="true" className="ink:text-muted">
              —
            </span>
            Open tickets assigned to her are unassigned.
          </li>
          <li className="ink:flex ink:gap-2">
            <span aria-hidden="true" className="ink:text-muted">
              —
            </span>
            Her messages and ticket history remain intact.
          </li>
        </ul>
        <div className="ink:mt-4 ink:flex ink:flex-wrap ink:justify-end ink:gap-2">
          <Button variant="outline" size="sm">
            Cancel
          </Button>
          <Button size="sm">
            <TriangleAlert className="ink:size-3.5" aria-hidden="true" />
            Suspend member
          </Button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- Empty states ------------------------------ */

const EMPTY_ICON: Record<EmptyStateId, LucideIcon> = {
  "nothing-yet": Inbox,
  "no-matches": SearchX,
  "filtered-to-nothing": ListFilter,
  "permission-denied": ShieldAlert,
};

export function EmptyState({ id }: { id: EmptyStateId }) {
  const state = emptyStates[id];
  const Icon = EMPTY_ICON[id];

  return (
    <div className="ink:flex ink:h-full ink:flex-col ink:items-start ink:gap-3 ink:rounded-panel ink:border ink:border-line ink:bg-paper ink:p-5">
      <span className="ink:flex ink:size-10 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-line ink:bg-paper">
        <Icon className="ink:size-4 ink:text-ink" aria-hidden="true" />
      </span>
      <span className="ink-micro ink:text-muted">{state.label}</span>
      <h4 className="ink:text-[1rem] ink:leading-6 ink:font-semibold">
        {state.title}
      </h4>
      <p className="ink:max-w-[42ch] ink:text-body ink:text-muted">
        {state.body}
      </p>
      <Button variant="outline" size="sm" className="ink:mt-auto">
        {state.action}
      </Button>
    </div>
  );
}

/* -------------------------------- Access denied ----------------------------- */

export function AccessDenied() {
  return (
    <div className="ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <div className="ink:flex ink:flex-col ink:gap-4 ink:p-5 ink:sm:p-6">
        <div className="ink:flex ink:items-start ink:gap-3">
          <span className="ink:flex ink:size-10 ink:shrink-0 ink:items-center ink:justify-center ink:rounded-tag ink:border ink:border-ink">
            <ShieldAlert className="ink:size-4" aria-hidden="true" />
          </span>
          <div className="ink:min-w-0">
            <p className="ink-micro ink:text-muted">Access denied · P-23</p>
            <h4 className="ink:mt-1 ink:text-title ink:font-semibold ink:text-ink">
              {emptyStates["permission-denied"].title}
            </h4>
          </div>
        </div>
        <p className="ink:max-w-[60ch] ink:text-body ink:text-ink-2">
          {emptyStates["permission-denied"].body}
        </p>
        <div className="ink:flex ink:flex-wrap ink:items-center ink:gap-2">
          <span className="ink:text-small ink:text-muted">Your role</span>
          <RoleTag role="agent" />
          <span className="ink:text-small ink:text-muted">
            · Allowed: work the queue, open any ticket, reply and add notes.
          </span>
        </div>
        <div className="ink:flex ink:flex-wrap ink:gap-2 ink:border-t ink:border-line ink:pt-4">
          <Button size="sm">Go to the queue</Button>
          <Button variant="ghost" size="sm">
            Back to the inbox
          </Button>
        </div>
      </div>
      <div className="ink:border-t ink:border-line ink:px-5 ink:py-3 ink:sm:px-6">
        <p className="ink:text-small ink:text-muted">
          Permission states are designed, not absent. A direct URL never renders
          a blank page.
        </p>
      </div>
    </div>
  );
}

/* A labelled panel helper for the record specimens. */
export function RecordPanel({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <div className="ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2 ink:border-b ink:border-line ink:px-4 ink:py-2.5">
        <span className="ink-micro ink:text-ink">{title}</span>
        {meta}
      </div>
      <div className="ink:px-4">{children}</div>
    </div>
  );
}
