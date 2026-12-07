import { Check, CircleAlert, Lock, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { tickets } from "../../_shared/content";
import { QueueRow } from "./product";
import { Button, Input, Spinner, buttonClass } from "./ui";

const ticket = tickets[0];

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ink:flex ink:min-h-24 ink:w-full ink:min-w-0 ink:flex-col ink:gap-2 ink:rounded-control ink:border ink:border-line-soft ink:p-3">
      <span className="ink:text-[0.625rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase">
        {label}
      </span>
      <div className="ink:flex ink:w-full ink:min-w-0 ink:flex-1 ink:items-center">
        {children}
      </div>
    </div>
  );
}

type MatrixState = {
  label: string;
  note: string;
  button: ReactNode;
  input: ReactNode;
  row: ReactNode;
};

const states: MatrixState[] = [
  {
    label: "Default",
    note: "Resting",
    button: <Button>Save changes</Button>,
    input: <Input aria-label="Email address" placeholder="name@example.com" />,
    row: <QueueRow ticket={ticket} />,
  },
  {
    label: "Hover",
    note: "Pointer over",
    button: <Button className="ink-force-primary-hover">Save changes</Button>,
    input: (
      <Input
        aria-label="Email address"
        defaultValue="name@example.com"
        className="ink-force-input-hover"
      />
    ),
    row: <QueueRow ticket={ticket} className="ink-force-hover" />,
  },
  {
    label: "Focus-visible",
    note: "2px ink, 2px offset",
    button: <Button className="ink-force-focus">Save changes</Button>,
    input: (
      <Input
        aria-label="Email address"
        defaultValue="name@example.com"
        className="ink-force-focus"
      />
    ),
    row: <QueueRow ticket={ticket} className="ink-force-focus-inset" />,
  },
  {
    label: "Active / pressed",
    note: "Pointer down, 1px shift",
    button: <Button className="ink-force-primary-active">Save changes</Button>,
    input: (
      <Input
        aria-label="Email address"
        defaultValue="name@example.com"
        className="ink-force-input-pressed"
      />
    ),
    row: <QueueRow ticket={ticket} className="ink-force-row-pressed" />,
  },
  {
    label: "Selected",
    note: "Toggle, row and text selection",
    button: (
      <Button
        variant="outline"
        aria-pressed="true"
        className="ink:border-2 ink:border-ink ink:font-semibold"
      >
        <Check className="ink:size-3.5" aria-hidden="true" />
        Open
      </Button>
    ),
    input: (
      <div className="ink:flex ink:h-8 ink:w-full ink:items-center ink:rounded-control ink:border ink:border-control ink:px-2.5 ink:text-body">
        <span>Northwind</span>{" "}
        <span className="ink:bg-ink ink:text-paper">Supply</span>
      </div>
    ),
    row: <QueueRow ticket={ticket} selected />,
  },
  {
    label: "Disabled",
    note: "Labelled, no pointer, no focus",
    button: <Button disabled>Save changes</Button>,
    input: (
      <Input
        aria-label="Email address"
        disabled
        defaultValue="name@example.com"
      />
    ),
    row: <QueueRow ticket={ticket} disabled />,
  },
  {
    label: "Loading",
    note: "Label stays, spinner turns",
    button: (
      <Button disabled>
        <Spinner className="ink:size-3.5" />
        Saving…
      </Button>
    ),
    input: <div className="ink-skeleton ink:h-8 ink:w-full" />,
    row: <QueueRow ticket={ticket} loading />,
  },
  {
    label: "Invalid",
    note: "2px ink plus glyph and text",
    button: (
      <Button variant="danger">
        <TriangleAlert className="ink:size-3.5" aria-hidden="true" />
        Retry submission
      </Button>
    ),
    input: (
      <div className="ink:w-full">
        <Input
          aria-label="Email address"
          aria-invalid="true"
          aria-describedby="matrix-email-error"
          invalid
          defaultValue="elena@"
        />
        <p
          id="matrix-email-error"
          className="ink:mt-1 ink:flex ink:items-start ink:gap-1 ink:text-small ink:font-medium ink:text-ink"
        >
          <CircleAlert
            className="ink:mt-px ink:size-3 ink:shrink-0"
            aria-hidden="true"
          />
          Enter a complete email address.
        </p>
      </div>
    ),
    row: <QueueRow ticket={ticket} invalid />,
  },
  {
    label: "Read-only",
    note: "Presented, not editable",
    button: (
      <span
        title="Read-only in this context"
        className={buttonClass({
          variant: "outline",
          className: "ink:cursor-default ink:text-muted",
        })}
      >
        <Lock className="ink:size-3.5" aria-hidden="true" />
        View only
      </span>
    ),
    input: (
      <Input
        aria-label="Organisation slug"
        readOnly
        defaultValue="northwind-supply"
        className="ink-readonly"
      />
    ),
    row: <QueueRow ticket={ticket} readOnly />,
  },
];

export function StateMatrix() {
  return (
    <div className="ink:flex ink:flex-col">
      <div className="ink:mb-2 ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2">
        <p className="ink:text-small ink:text-muted">
          Nine states, three components, all rendered at once. Pinned cells use
          the production declarations, not a screenshot.
        </p>
        <p className="ink:text-small ink:text-muted">
          Read-only and invalid are labelled where the platform has no native
          control state.
        </p>
      </div>
      {states.map((state, index) => (
        <div
          key={state.label}
          className="ink:border-t ink:border-line ink:py-4"
        >
          <div className="ink:mb-3 ink:flex ink:flex-wrap ink:items-baseline ink:gap-x-3 ink:gap-y-1">
            <span className="ink-num ink:text-[0.625rem] ink:text-muted">
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3 className="ink:text-body ink:font-semibold">{state.label}</h3>
            <span className="ink:text-small ink:text-muted">{state.note}</span>
          </div>
          <div className="ink:grid ink:grid-cols-1 ink:gap-3 ink:sm:grid-cols-3">
            <Cell label="Button">{state.button}</Cell>
            <Cell label="Input">{state.input}</Cell>
            <Cell label="Queue row">{state.row}</Cell>
          </div>
        </div>
      ))}
    </div>
  );
}
