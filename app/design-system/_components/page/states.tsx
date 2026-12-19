import { cn } from "cn";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

import {
  conversationTicketKey,
  tickets,
  type Ticket,
} from "@/app/design-system/_data/content";
import { CAP, Subhead } from "@/app/design-system/_components/vocabulary";
import { Section } from "./shared";

type StateId =
  | "default"
  | "hover"
  | "focus"
  | "active"
  | "selected"
  | "disabled"
  | "loading"
  | "invalid"
  | "read-only";

const STATE_LABELS: Record<StateId, string> = {
  default: "Default",
  hover: "Hover",
  focus: "Focus-visible",
  active: "Active",
  selected: "Selected",
  disabled: "Disabled",
  loading: "Loading",
  invalid: "Invalid",
  "read-only": "Read-only",
};

const STATE_IDS = Object.keys(STATE_LABELS) as StateId[];

const pinnedFocus =
  "outline-2 outline-solid outline-offset-2 outline-ring border-ring";
const pinnedFocusInset =
  "outline-2 outline-solid -outline-offset-2 outline-ring";

/** The queue row is a named ticket, not whichever fixture happens to be first. */
const QUEUE_PREVIEW_TICKET = tickets.find(
  (ticket) => ticket.key === conversationTicketKey,
);

function MatrixPlate({
  state,
  note,
  children,
}: {
  state: StateId;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-border bg-card p-2.5">
      <p className={cn(CAP, "min-h-8 font-medium text-foreground")}>
        {STATE_LABELS[state]}
      </p>
      <div className="mt-2 flex min-h-14 items-center">{children}</div>
      <p className={cn(CAP, "mt-2")}>{note}</p>
    </div>
  );
}

function StateButton({ state }: { state: StateId }) {
  const stateName = STATE_LABELS[state];

  switch (state) {
    case "hover":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className="w-full bg-primary/80"
        >
          Send reply
        </Button>
      );
    case "focus":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className={cn("w-full", pinnedFocus)}
        >
          Send reply
        </Button>
      );
    case "active":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className="w-full translate-y-px bg-primary/70"
        >
          Send reply
        </Button>
      );
    case "selected":
      return (
        <Button
          aria-label={`Assigned — ${stateName}`}
          aria-pressed="true"
          size="sm"
          variant="secondary"
          className="w-full"
        >
          Assigned
        </Button>
      );
    case "disabled":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          disabled
          className="w-full"
        >
          Send reply
        </Button>
      );
    case "loading":
      return (
        <Button
          aria-label={`Sending — ${stateName}`}
          size="sm"
          disabled
          aria-busy="true"
          className="w-full"
        >
          <Spinner
            aria-hidden="true"
            className="size-3.5 border-primary-foreground/50 border-t-primary-foreground"
          />
          Sending
        </Button>
      );
    case "invalid":
      return (
        <Button
          aria-label={`Suspend — ${stateName}`}
          size="sm"
          aria-invalid="true"
          className="w-full border-destructive"
        >
          Suspend
        </Button>
      );
    case "read-only":
      return (
        <Button
          aria-label={`Closed — ${stateName}`}
          size="sm"
          variant="outline"
          disabled
          className="w-full"
        >
          <Lock aria-hidden="true" className="size-3" />
          Closed
        </Button>
      );
    default:
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className="w-full"
        >
          Send reply
        </Button>
      );
  }
}

function StateInput({ state }: { state: StateId }) {
  switch (state) {
    case "hover":
      return (
        <Input
          aria-label="Search tickets — hover, pinned"
          className="border-foreground/60 text-base"
          placeholder="Search tickets"
        />
      );
    case "focus":
      return (
        <Input
          aria-label="Search tickets — focus-visible, pinned"
          className={cn("text-base", pinnedFocus)}
          defaultValue="TCK-1042"
        />
      );
    case "active":
      return (
        <Input
          aria-label="Search tickets — active"
          className="border-ring text-base"
          defaultValue="TCK-1042"
        />
      );
    case "selected":
      return (
        <Input
          aria-label="Search tickets — text selected"
          className="text-base selection:bg-primary/30 selection:text-foreground"
          defaultValue="TCK-1042"
        />
      );
    case "disabled":
      return (
        <Input
          aria-label="Search tickets — disabled"
          disabled
          defaultValue="Unavailable"
          className="text-base"
        />
      );
    case "loading":
      return (
        <div className="w-full">
          <Skeleton className="h-9 w-full" />
          <span className="sr-only">Loading field</span>
        </div>
      );
    case "invalid":
      return (
        <Input
          aria-label="Search tickets — invalid"
          aria-invalid="true"
          defaultValue="not-an-email"
          className="text-base"
        />
      );
    case "read-only":
      return (
        <Input
          aria-label="Search tickets — read-only"
          readOnly
          defaultValue="TCK-1042"
          className="text-base read-only:bg-muted read-only:text-muted-foreground"
        />
      );
    default:
      return (
        <Input
          aria-label="Search tickets — default"
          placeholder="Search tickets"
          className="text-base"
        />
      );
  }
}

function queueRowClass(state: StateId) {
  const hasBorder = ![
    "hover",
    "focus",
    "active",
    "selected",
    "invalid",
  ].includes(state);

  return cn(
    "flex h-14 w-full min-w-0 items-center gap-2 rounded-md px-2",
    state === "hover" && "bg-muted/60",
    state === "focus" && cn("bg-card", pinnedFocusInset),
    (state === "active" || state === "selected") && "bg-muted",
    state === "invalid" && "border-l-2 border-destructive",
    hasBorder && "border border-transparent",
  );
}

function QueueIndicator({ state }: { state: StateId }) {
  switch (state) {
    case "selected":
      return <span className="h-9 w-0.5 shrink-0 rounded-full bg-ring" />;
    case "read-only":
      return (
        <Lock
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      );
    case "invalid":
      return <span className="size-1.5 shrink-0 rounded-full bg-destructive" />;
    default:
      return <span className="size-1.5 shrink-0 rounded-full bg-ring" />;
  }
}

function queueSubjectTextClass(state: StateId) {
  if (state === "invalid") return "text-destructive";
  if (state === "disabled" || state === "read-only") {
    return "text-muted-foreground";
  }
  return "text-foreground";
}

function QueueSubject({ state, ticket }: { state: StateId; ticket: Ticket }) {
  const text = state === "invalid" ? "Retry" : ticket.subject;

  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className={cn(CAP, "truncate")}>{ticket.key}</span>
      <span className={cn(CAP, "truncate", queueSubjectTextClass(state))}>
        {text}
      </span>
    </span>
  );
}

function QueuePreview({ state, ticket }: { state: StateId; ticket: Ticket }) {
  return (
    <div aria-hidden="true" className={queueRowClass(state)}>
      {state === "loading" ? (
        <div className="flex w-full flex-col gap-1.5">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-3 w-full" />
        </div>
      ) : (
        <>
          <QueueIndicator state={state} />
          <QueueSubject state={state} ticket={ticket} />
        </>
      )}
    </div>
  );
}

const BUTTON_STATE_NOTES: Record<StateId, string> = {
  default: "Primary fill, pill, caption label.",
  hover: "Pinned. One step lighter; no shadow.",
  focus: "Pinned. 2px ring, 2px offset.",
  active: "Pressed, darker fill, 1px shift.",
  selected: "Toggle on: secondary, not accent.",
  disabled: "Muted fill, muted label.",
  loading: "Spinner, aria-busy, label stays.",
  invalid: "No native button state; destructive boundary only.",
  "read-only": "Expressed as disabled with a reason.",
};

const INPUT_STATE_NOTES: Record<StateId, string> = {
  default: "1px control line on paper.",
  hover: "Pinned. Boundary darkens.",
  focus: "Pinned. Ring plus ring border.",
  active: "Editing; caret visible.",
  selected: "Text selection, not a container state.",
  disabled: "Muted fill, cursor not allowed.",
  loading: "Skeleton holds the control height.",
  invalid: "Destructive boundary, message below.",
  "read-only": "Muted fill, muted text.",
};

const QUEUE_STATE_NOTES: Record<StateId, string> = {
  default: "56px, hairline, no fill.",
  hover: "Pinned. One surface step only.",
  focus: "Pinned. Ring sits inside the row.",
  active: "Pressed, muted fill.",
  selected: "Muted fill plus 2px action bar.",
  disabled: "Muted text, still legible.",
  loading: "Skeleton keeps the 56px height.",
  invalid: "Conflict text plus retry.",
  "read-only": "Lock glyph plus label.",
};

export function StateMatrix() {
  return (
    <Section
      id="states"
      title="State matrix"
      description="Nine states, three components. Hover and focus are pinned with the exact utility classes; every live control elsewhere on this page carries the real focus-visible outline. Where a state does not exist natively, the plate says what is rendered instead."
    >
      <div className="space-y-8">
        {[
          {
            title: "Button",
            description: "Primary unless the state changes the variant.",
            notes: BUTTON_STATE_NOTES,
            render: (state: StateId) => <StateButton state={state} />,
          },
          {
            title: "Input",
            description: "36px control, 16px value, 6px radius.",
            notes: INPUT_STATE_NOTES,
            render: (state: StateId) => <StateInput state={state} />,
          },
          {
            title: "Queue row",
            description: "56px at wide widths; the subject truncates.",
            notes: QUEUE_STATE_NOTES,
            render: (state: StateId) =>
              QUEUE_PREVIEW_TICKET ? (
                <QueuePreview state={state} ticket={QUEUE_PREVIEW_TICKET} />
              ) : null,
          },
        ].map((row) => (
          <div key={row.title}>
            <Subhead note={row.description}>{row.title}</Subhead>
            <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 min-[1200px]:grid-cols-9">
              {STATE_IDS.map((state) => (
                <MatrixPlate key={state} state={state} note={row.notes[state]}>
                  {row.render(state)}
                </MatrixPlate>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
