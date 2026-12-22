"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { BIDI_ISOLATE } from "@/lib/i18n/bidi";
import { canChangeAssignee } from "@/lib/permissions/matrix";
import type { StaffRole } from "@/lib/permissions/roles";
import { QUEUE_PRIORITY } from "@/features/tickets/components/queue-labels";
import { TICKET_STATUS_CLASSES } from "@/features/tickets/components/status-style";
import type { AssigneeOption } from "@/features/tickets/schemas";
import type { StaffTicketDetail } from "@/features/tickets/queries";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { AssigneeControlLive } from "./assignee-control-live";
import { PriorityControlLive } from "./priority-control-live";
import { RailCloseTicketAction } from "./status-action-live";
import { StatusControlLive } from "./status-control-live";
import { TicketDetailsBody } from "./ticket-details-body";
import { assigneeDisplay, initials } from "./person-label";

export { TicketSummary } from "./ticket-details-body";

// Everything P-10's rail controls need from the page. The rail and the sheet
// each mount their own instances, so each converges from these props.
export type AssignmentProps = {
  orgSlug: string;
  assignableStaff: AssigneeOption[];
  staffListFailed: boolean;
  currentUserId: string;
  role: StaffRole;
  reviewHref: string;
};

const CHANGE_ACTION =
  "inline-flex min-h-6 shrink-0 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:min-h-11";

type RailSection = "assignee" | "priority" | "status";

function assigneeControl(
  ticket: StaffTicketDetail,
  assignment: AssignmentProps,
  idPrefix: string,
) {
  return (
    <AssigneeControlLive
      idPrefix={idPrefix}
      orgSlug={assignment.orgSlug}
      ticketId={ticket.id}
      version={ticket.version}
      currentAssignee={ticket.assignee}
      assignableStaff={assignment.assignableStaff}
      staffListFailed={assignment.staffListFailed}
      currentUserId={assignment.currentUserId}
      role={assignment.role}
      reviewHref={assignment.reviewHref}
    />
  );
}

function statusControl(
  ticket: StaffTicketDetail,
  assignment: AssignmentProps,
  idPrefix: string,
) {
  return (
    <StatusControlLive
      idPrefix={idPrefix}
      orgSlug={assignment.orgSlug}
      ticketId={ticket.id}
      version={ticket.version}
      status={ticket.status}
      reviewHref={assignment.reviewHref}
    />
  );
}

function priorityControl(
  ticket: StaffTicketDetail,
  assignment: AssignmentProps,
  idPrefix: string,
) {
  return (
    <PriorityControlLive
      idPrefix={idPrefix}
      orgSlug={assignment.orgSlug}
      ticketId={ticket.id}
      version={ticket.version}
      priority={ticket.priority}
      ticketStatus={ticket.status}
      reviewHref={assignment.reviewHref}
    />
  );
}

// The desktop rail's read-only fact values, mirroring the frame rows: the
// assignee PersonRow (initials avatar plus name), the priority glyph plus
// word, and the status dot plus word.
function RailAssigneeValue({ ticket }: { ticket: StaffTicketDetail }) {
  const t = useTranslations();
  const { name, label } = assigneeDisplay(ticket, t("Common.deletedUser"));

  return (
    <span className="flex min-w-0 items-center gap-2">
      {ticket.assignee ? (
        <span
          aria-hidden="true"
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
        >
          {initials(label ?? "")}
        </span>
      ) : null}
      <span
        dir={name ? "auto" : undefined}
        className={cn(
          "truncate text-[13px] leading-5 font-medium text-foreground",
          BIDI_ISOLATE,
        )}
      >
        {label ?? t("Common.assignee.unassigned")}
      </span>
    </span>
  );
}

function RailPriorityValue({ ticket }: { ticket: StaffTicketDetail }) {
  const t = useTranslations("Tickets.queuePriority");
  const priority = QUEUE_PRIORITY[ticket.priority];
  const PriorityIcon = priority.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[13px] leading-5 font-medium whitespace-nowrap",
        priority.className,
      )}
    >
      <PriorityIcon aria-hidden="true" className="size-3 shrink-0" />
      {t(ticket.priority)}
    </span>
  );
}

function RailStatusValue({ ticket }: { ticket: StaffTicketDetail }) {
  const t = useTranslations("Tickets.queueStatus");
  const statusClassName = TICKET_STATUS_CLASSES[ticket.status];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-[13px] leading-5 font-medium whitespace-nowrap",
        statusClassName,
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-current"
      />
      {t(ticket.status)}
    </span>
  );
}

// The desktop rail, 280px in the page grid. It is a surface panel, not an
// inset: sections are separated by the same hairline the page uses. Sections
// rest read-only behind a quiet Change; Change expands that section's
// radiogroup editor in place (focus moves to the checked tile, Escape or
// Cancel collapses it and returns focus to the Change button). A closed
// ticket's rail is fully read-only: no Change, no visible Close ticket, and
// reopening happens only through the closed notice. The rail Close ticket
// action stays mounted in every status (its form renders only while
// resolved) so the resolved-to-closed flip can still announce and move
// focus after the form leaves the tree.
export function TicketRail({
  ticket,
  assignment,
  attachments,
}: {
  ticket: StaffTicketDetail;
  assignment: AssignmentProps;
  attachments?: readonly AttachmentSummary[];
}) {
  const [editing, setEditing] = useState<RailSection | null>(null);
  const railRef = useRef<HTMLElement>(null);
  const previousEditing = useRef<RailSection | null>(null);
  const t = useTranslations();
  const closed = ticket.status === "closed";
  const previousClosed = useRef(closed);
  const [previousClosedState, setPreviousClosedState] = useState(closed);

  // A close landing while an editor is open — the Status tile itself, or the
  // rail Close ticket used from another section — collapses it during the
  // same render: a closed rail is fully read-only, so no live tiles and no
  // Change button to return focus to. Adjusting during render (rather than
  // in an effect) keeps the closed rail from ever painting the editor.
  if (closed !== previousClosedState) {
    setPreviousClosedState(closed);
    if (closed) {
      setEditing(null);
    }
  }
  const canChangeAssigneeHere =
    !closed &&
    !assignment.staffListFailed &&
    canChangeAssignee({
      actor: {
        userId: assignment.currentUserId,
        role: assignment.role,
        status: "active",
      },
      currentAssigneeUserId: ticket.assignee?.userId ?? null,
      targetAssigneeUserId: null,
    });

  // Expansion focuses the editor's checked tile; collapsing returns focus to
  // the section's Change button. The head's Change status trigger clicks the
  // same button, so both entry points share this behaviour.
  useEffect(() => {
    const rail = railRef.current;
    if (rail) {
      if (editing) {
        const tile =
          rail.querySelector<HTMLInputElement>(
            `[data-rail-editor="${editing}"] input[type="radio"]:checked:not(:disabled)`,
          ) ??
          rail.querySelector<HTMLInputElement>(
            `[data-rail-editor="${editing}"] input[type="radio"]:not(:disabled)`,
          );
        tile?.focus();
      } else if (previousEditing.current) {
        rail
          .querySelector<HTMLButtonElement>(
            `[data-rail-change="${previousEditing.current}"]`,
          )
          ?.focus();
      }
    }
    previousEditing.current = editing;
  }, [editing]);

  // On the close flip focus moves to the closed notice, mirroring the rail
  // and phone close actions (whose own announcement/focus effect targets the
  // same heading when they initiated the close). A ticket that loads already
  // closed never runs this: previousClosed seeds from the first render.
  useEffect(() => {
    const wasClosed = previousClosed.current;
    previousClosed.current = closed;
    if (!wasClosed && closed) {
      document.getElementById("staff-closed-title")?.focus();
    }
  }, [closed]);

  function railSection(
    name: RailSection,
    label: string,
    readOnly: ReactNode,
    editor: ReactNode,
    editable: boolean,
    afterReadOnly?: ReactNode,
  ) {
    if (editing === name && !closed) {
      return (
        <div data-rail-editor={name}>
          {editor}
          <div className="mt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className={CHANGE_ACTION}
            >
              {t("Common.actions.cancel")}
            </button>
          </div>
        </div>
      );
    }

    return (
      <>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">{readOnly}</div>
          {editable ? (
            <button
              type="button"
              data-rail-change={name}
              {...(name === "status"
                ? { "data-change-status-edit": true }
                : {})}
              aria-label={t("Tickets.staffDetail.changeLabel", { label })}
              onClick={() => setEditing(name)}
              className={CHANGE_ACTION}
            >
              {t("Tickets.staffDetail.change")}
            </button>
          ) : null}
        </div>
        {afterReadOnly}
      </>
    );
  }

  return (
    <aside
      ref={railRef}
      aria-label={t("Tickets.staffDetail.ticketContext")}
      data-ticket-rail
      onKeyDown={(event) => {
        if (event.key === "Escape" && editing) {
          setEditing(null);
        }
      }}
      className="hidden self-start overflow-hidden rounded-xl border border-border bg-card xl:block"
    >
      <TicketDetailsBody
        ticket={ticket}
        idPrefix="rail"
        variant="rail"
        attachments={attachments}
        assigneeControl={railSection(
          "assignee",
          t("Tickets.staffDetail.fact.assignee"),
          <RailAssigneeValue ticket={ticket} />,
          assigneeControl(ticket, assignment, "rail"),
          canChangeAssigneeHere,
        )}
        priorityControl={railSection(
          "priority",
          t("Tickets.staffDetail.fact.priority"),
          <RailPriorityValue ticket={ticket} />,
          priorityControl(ticket, assignment, "rail"),
          !closed,
        )}
        statusControl={railSection(
          "status",
          t("Tickets.staffDetail.fact.status"),
          <RailStatusValue ticket={ticket} />,
          statusControl(ticket, assignment, "rail"),
          !closed,
          // Always mounted (same wrapper in every status) so the component
          // survives the resolved-to-closed flip and its announcement/focus
          // effect runs; it renders the Close form only while resolved.
          <div className={ticket.status === "resolved" ? "mt-1" : undefined}>
            <RailCloseTicketAction
              status={ticket.status}
              orgSlug={assignment.orgSlug}
              ticketId={ticket.id}
              version={ticket.version}
              reviewHref={assignment.reviewHref}
            />
          </div>,
        )}
      />
    </aside>
  );
}

// The phone and tablet entry to the rail. It is the head's quiet action and
// opens the frame's details surface: a 480px right drawer from 720px and a
// full-screen panel below it. The accessible name stays "Ticket details".
// The sheet and panel carry the radiogroup editors in Status, Priority,
// Assignee order.
export function TicketDetailsAction({
  ticket,
  assignment,
  attachments,
}: {
  ticket: StaffTicketDetail;
  assignment: AssignmentProps;
  attachments?: readonly AttachmentSummary[];
}) {
  const t = useTranslations("Tickets.staffDetail");

  return (
    <Dialog.Root>
      <Dialog.Trigger className="inline-flex h-11 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {t("ticketDetails")}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/60 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 top-14 bottom-0 z-50 flex flex-col overflow-hidden rounded-t-xl border-t border-border bg-card text-card-foreground outline-none transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 md:inset-x-auto md:end-0 md:w-[480px] md:rounded-none md:border-t-0 md:border-s">
          <div className="flex h-3.5 shrink-0 items-center justify-center md:hidden">
            <span className="h-1 w-9 rounded-full bg-border" />
          </div>
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 px-6 md:h-16">
            <Dialog.Title className="text-[22px] leading-[30px] font-semibold text-foreground">
              {t("ticketDetails")}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("closeTicketDetails")}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <XIcon aria-hidden="true" className="size-4" />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-4">
            <TicketDetailsBody
              ticket={ticket}
              idPrefix="sheet"
              variant="sheet"
              attachments={attachments}
              assigneeControl={assigneeControl(ticket, assignment, "sheet")}
              statusControl={statusControl(ticket, assignment, "sheet")}
              priorityControl={priorityControl(ticket, assignment, "sheet")}
            />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
