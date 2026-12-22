import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { BIDI_ISOLATE } from "@/lib/i18n/bidi";
import { AttachmentRow } from "@/features/attachments/components/attachment-row";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { QUEUE_PRIORITY } from "@/features/tickets/components/queue-labels";
import { TICKET_STATUS_CLASSES } from "@/features/tickets/components/status-style";
import type { StaffTicketDetail } from "@/features/tickets/queries";
import { assigneeDisplay, initials } from "./person-label";

export const CAPTION =
  "text-[13px] leading-5 font-medium text-muted-foreground";

// Null means the requester's account was deleted; the caller renders the
// localized "Deleted User" label.
export function requesterName(ticket: StaffTicketDetail): string | null {
  return ticket.requester.isDeleted ? null : ticket.requester.displayName;
}

type FactProps = {
  idPrefix: string;
  name: string;
  label: string;
  children: ReactNode;
};

// One rail fact. The caption names its control through aria-labelledby and
// renders the label only; the caller's control owns any reason or notice.
function Fact({ idPrefix, name, label, children }: FactProps) {
  return (
    <div className="px-6 py-3">
      <p id={`${idPrefix}-${name}-label`} className={CAPTION}>
        {label}
      </p>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

// The requester PersonRow: an initials avatar, the display name and the
// trailing request count in this organisation. Email stays omitted: profiles
// carry no email column (SPEC §8.1) and auth.users is never read for another
// user through this staff transaction.
function RequesterRow({ ticket }: { ticket: StaffTicketDetail }) {
  const t = useTranslations();
  const name = requesterName(ticket);
  const displayName = name ?? t("Conversations.thread.deletedUser");
  const { requestCount } = ticket.requester;

  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
      >
        {initials(displayName)}
      </span>
      <span
        dir={name ? "auto" : undefined}
        className={cn(
          "min-w-0 flex-1 break-words text-[13px] leading-5 font-medium text-foreground",
          BIDI_ISOLATE,
        )}
      >
        {displayName}
      </span>
      {typeof requestCount === "number" ? (
        <span className="shrink-0 text-[13px] leading-5 text-muted-foreground">
          {t("Tickets.list.count", { count: requestCount })}
        </span>
      ) : null}
    </div>
  );
}

// Below xl the rail becomes the frame's 66px full-bleed summary band: three
// captioned fields on a surface, between the head and the conversation. The
// status column takes the widest share and neither its label nor the
// assignee name is truncated, so "Waiting for customer" and long names such
// as "Emma Hartley" always render in full at phone width; they wrap
// instead of ellipsising.
export function TicketSummary({ ticket }: { ticket: StaffTicketDetail }) {
  const t = useTranslations();
  const statusT = useTranslations("Tickets.queueStatus");
  const priorityT = useTranslations("Tickets.queuePriority");
  const statusClassName = TICKET_STATUS_CLASSES[ticket.status];
  const priority = QUEUE_PRIORITY[ticket.priority];
  const PriorityIcon = priority.icon;
  // The initials chip follows the rendered label; `name` stays null for a
  // deleted or missing assignee so only real user text gets dir="auto".
  const assignee = assigneeDisplay(ticket, t("Common.deletedUser"));

  return (
    <section
      aria-label={t("Tickets.staffDetail.summaryLabel")}
      data-ticket-summary
      className="grid shrink-0 grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.5fr)] gap-3 border-y border-border bg-card px-4 py-2 md:mb-6 md:px-8 xl:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>
          {t("Tickets.staffDetail.fact.assignee")}
        </span>
        <span className="flex min-h-6 min-w-0 items-center gap-2">
          {assignee.label ? (
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
            >
              {initials(assignee.label)}
            </span>
          ) : null}
          <span
            dir={assignee.name ? "auto" : undefined}
            className={cn(
              "min-w-0 text-base leading-6 break-words text-foreground",
              BIDI_ISOLATE,
            )}
          >
            {assignee.label ?? t("Common.assignee.unassigned")}
          </span>
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>
          {t("Tickets.staffDetail.fact.priority")}
        </span>
        <span
          className={cn(
            "inline-flex h-6 min-w-0 items-center gap-1 font-medium whitespace-nowrap",
            priority.className,
          )}
        >
          <PriorityIcon aria-hidden="true" className="size-3 shrink-0" />
          <span className="truncate">{priorityT(ticket.priority)}</span>
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className={CAPTION}>{t("Tickets.staffDetail.fact.status")}</span>
        <span
          className={cn(
            "inline-flex min-h-6 min-w-0 items-center gap-2 font-medium",
            statusClassName,
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          <span className="min-w-0">{statusT(ticket.status)}</span>
        </span>
      </div>
    </section>
  );
}

export type TicketDetailsVariant = "rail" | "sheet";

export type TicketDetailsBodyProps = {
  ticket: StaffTicketDetail;
  idPrefix: string;
  assigneeControl: ReactNode;
  statusControl: ReactNode;
  priorityControl: ReactNode;
  // Rail shows read-only facts followed by this quiet action under Status
  // (the resolved-only Close ticket); the sheet never passes it.
  closeAction?: ReactNode;
  // Flattened ticket attachments (the page passes every message's available
  // attachments in thread order). Omitted or empty renders no section.
  attachments?: readonly AttachmentSummary[];
  // The desktop rail orders Assignee, Priority, Status; the phone/tablet
  // sheet and panel order Status, Priority, Assignee. Defaults to the rail
  // order so existing callers keep their layout.
  variant?: TicketDetailsVariant;
};

// The P-10 facts: Assignee, Priority, Status and Requester (plus Attachments
// below the requester when the ticket has any), with the three live editor
// slots S-06 and S-07 own. Each caption names its control once through
// aria-labelledby and renders the caller's control in its slot. Ticket
// history stays absent until S-10 and is never rendered here.
export function TicketDetailsBody({
  ticket,
  idPrefix,
  assigneeControl,
  statusControl,
  priorityControl,
  closeAction,
  attachments,
  variant = "rail",
}: TicketDetailsBodyProps) {
  const t = useTranslations("Tickets.staffDetail.fact");
  const statusFact = (
    <Fact key="status" idPrefix={idPrefix} name="status" label={t("status")}>
      {statusControl}
      {closeAction ? <div className="mt-2">{closeAction}</div> : null}
    </Fact>
  );
  const priorityFact = (
    <Fact
      key="priority"
      idPrefix={idPrefix}
      name="priority"
      label={t("priority")}
    >
      {priorityControl}
    </Fact>
  );
  const assigneeFact = (
    <Fact
      key="assignee"
      idPrefix={idPrefix}
      name="assignee"
      label={t("assignee")}
    >
      {assigneeControl}
    </Fact>
  );
  const orderedFacts =
    variant === "sheet"
      ? [statusFact, priorityFact, assigneeFact]
      : [assigneeFact, priorityFact, statusFact];

  return (
    <div data-ticket-details-body className="divide-y divide-border">
      {orderedFacts}

      <Fact idPrefix={idPrefix} name="requester" label={t("requester")}>
        <RequesterRow ticket={ticket} />
      </Fact>

      {attachments && attachments.length > 0 ? (
        <Fact idPrefix={idPrefix} name="attachments" label={t("attachments")}>
          <div data-ticket-attachments className="divide-y divide-border">
            {attachments.map((attachment) => (
              <AttachmentRow key={attachment.id} attachment={attachment} />
            ))}
          </div>
        </Fact>
      ) : null}
    </div>
  );
}
