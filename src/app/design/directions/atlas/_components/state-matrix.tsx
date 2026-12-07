import { clsx } from "cn";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";

export type StateId =
  | "default"
  | "hover"
  | "focus"
  | "active"
  | "selected"
  | "disabled"
  | "loading"
  | "invalid"
  | "read-only";

export const STATE_LABELS: Record<StateId, string> = {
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

function Plate({
  state,
  note,
  children,
}: {
  state: StateId;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className="atlas:flex atlas:min-w-0 atlas:flex-col atlas:overflow-hidden atlas:rounded-surface atlas:border atlas:border-silver atlas:bg-snow atlas:p-2.5">
      <p className="atlas:min-h-10 atlas:text-caption atlas:leading-caption atlas:font-medium atlas:text-ink">
        {STATE_LABELS[state]}
      </p>
      <div className="atlas:mt-2 atlas:flex atlas:h-16 atlas:items-center">
        {children}
      </div>
      <p className="atlas:mt-2 atlas:text-caption atlas:leading-caption atlas:text-smoke">
        {note}
      </p>
    </div>
  );
}

const previewButton =
  "atlas:inline-flex atlas:h-9 atlas:max-w-full atlas:items-center atlas:justify-center atlas:gap-1.5 atlas:whitespace-nowrap atlas:rounded-pill atlas:border atlas:px-2 atlas:text-caption atlas:leading-caption atlas:font-medium";

function ButtonPreview({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <span aria-hidden="true" className={clsx(previewButton, className)}>
      {children}
    </span>
  );
}

const BUTTON_PREVIEWS: Record<StateId, ReactNode> = {
  default: (
    <ButtonPreview className="atlas:border-transparent atlas:bg-charcoal atlas:text-snow">
      Send reply
    </ButtonPreview>
  ),
  hover: (
    <ButtonPreview className="atlas:border-transparent atlas:bg-charcoal-hover atlas:text-snow">
      Send reply
    </ButtonPreview>
  ),
  focus: (
    <ButtonPreview className="atlas-focus-pinned atlas:border-transparent atlas:bg-charcoal atlas:text-snow">
      Send reply
    </ButtonPreview>
  ),
  active: (
    <ButtonPreview className="atlas:border-transparent atlas:bg-charcoal-active atlas:text-snow">
      Send reply
    </ButtonPreview>
  ),
  selected: (
    <ButtonPreview className="atlas:border-line atlas:bg-mist atlas:text-ink">
      Assigned
    </ButtonPreview>
  ),
  disabled: (
    <ButtonPreview className="atlas:border-silver atlas:bg-mist atlas:text-ash">
      Send reply
    </ButtonPreview>
  ),
  loading: (
    <ButtonPreview className="atlas:border-transparent atlas:bg-charcoal atlas:text-snow">
      <span
        aria-hidden="true"
        className="atlas:inline-block atlas:size-3.5 atlas:animate-spin atlas:rounded-full atlas:border-2 atlas:border-graphite atlas:border-t-snow"
      />
      Sending
    </ButtonPreview>
  ),
  invalid: (
    <ButtonPreview className="atlas:border-coral atlas:bg-snow atlas:text-coral">
      Suspend
    </ButtonPreview>
  ),
  "read-only": (
    <ButtonPreview className="atlas:border-silver atlas:bg-mist atlas:text-ash">
      <Lock aria-hidden="true" strokeWidth={1.5} className="atlas:size-3" />
      Closed
    </ButtonPreview>
  ),
};

const BUTTON_NOTES: Record<StateId, string> = {
  default: "Charcoal fill, pill, 13px.",
  hover: "Pinned. One step lighter.",
  focus: "Pinned. :focus-visible, 2px cobalt, 2px offset.",
  active: "Pressed, darker fill.",
  selected: "Toggle on: mist, not accent.",
  disabled: "Mist fill, ash label.",
  loading: "Label stays; spinner, aria-busy.",
  invalid: "No button invalid state; coral is destructive.",
  "read-only": "Expressed as disabled with a reason.",
};

const fieldBase =
  "atlas:flex atlas:h-9 atlas:w-full atlas:items-center atlas:gap-1.5 atlas:truncate atlas:rounded-inline atlas:border atlas:px-2 atlas:text-caption atlas:leading-caption";

const INPUT_PREVIEWS: Record<StateId, ReactNode> = {
  default: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-line atlas:bg-snow atlas:text-smoke",
      )}
    >
      Search
    </span>
  ),
  hover: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-graphite atlas:bg-snow atlas:text-smoke",
      )}
    >
      Search
    </span>
  ),
  focus: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas-focus-pinned atlas:border-cobalt atlas:bg-snow atlas:text-ink",
      )}
    >
      TCK-1042
      <span className="atlas:ml-0.5 atlas:inline-block atlas:h-4 atlas:w-px atlas:bg-ink" />
    </span>
  ),
  active: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-cobalt atlas:bg-snow atlas:text-ink",
      )}
    >
      TCK-1042
      <span className="atlas:ml-0.5 atlas:inline-block atlas:h-4 atlas:w-px atlas:bg-ink" />
    </span>
  ),
  selected: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-line atlas:bg-snow atlas:text-ink",
      )}
    >
      <span className="atlas:rounded-inline atlas:bg-mist atlas:px-0.5">
        TCK-1042
      </span>
    </span>
  ),
  disabled: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-silver atlas:bg-mist atlas:text-ash",
      )}
    >
      Unavailable
    </span>
  ),
  loading: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-line atlas:bg-snow atlas:text-ink",
      )}
    >
      Check
      <span className="atlas:ml-auto atlas:inline-block atlas:size-3.5 atlas:animate-spin atlas:rounded-full atlas:border-2 atlas:border-silver atlas:border-t-graphite" />
    </span>
  ),
  invalid: (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-coral atlas:bg-snow atlas:text-ink",
      )}
    >
      <span className="atlas:truncate">Not an email</span>
    </span>
  ),
  "read-only": (
    <span
      aria-hidden="true"
      className={clsx(
        fieldBase,
        "atlas:border-line atlas:bg-fog atlas:text-graphite",
      )}
    >
      TCK-1042
    </span>
  ),
};

const INPUT_NOTES: Record<StateId, string> = {
  default: "1px line, 3.57:1.",
  hover: "Boundary darkens.",
  focus: "Cobalt border and ring.",
  active: "Editing; caret visible.",
  selected: "Text selection is mist.",
  disabled: "Mist fill, ash text.",
  loading: "Async check, announced.",
  invalid: "Coral border, message below.",
  "read-only": "Fog fill, graphite text.",
};

const rowBase =
  "atlas:flex atlas:h-14 atlas:w-full atlas:items-center atlas:gap-2 atlas:rounded-inline atlas:border atlas:border-transparent atlas:px-2";

function QueuePreview({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <span aria-hidden="true" className={clsx(rowBase, className)}>
      {children}
    </span>
  );
}

function RowText({ muted = false }: { muted?: boolean }) {
  return (
    <span className="atlas:flex atlas:min-w-0 atlas:flex-1 atlas:flex-col">
      <span className="atlas:truncate atlas:text-caption atlas:leading-caption atlas:text-smoke">
        1042
      </span>
      <span
        className={clsx(
          "atlas:truncate atlas:text-caption atlas:leading-caption",
          muted ? "atlas:text-ash" : "atlas:text-ink",
        )}
      >
        Export fails at 80%
      </span>
    </span>
  );
}

const QUEUE_PREVIEWS: Record<StateId, ReactNode> = {
  default: (
    <QueuePreview className="atlas:bg-snow">
      <span
        aria-hidden="true"
        className="atlas:mt-1 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full atlas:bg-cobalt"
      />
      <RowText />
    </QueuePreview>
  ),
  hover: (
    <QueuePreview className="atlas:bg-fog">
      <span
        aria-hidden="true"
        className="atlas:mt-1 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full atlas:bg-cobalt"
      />
      <RowText />
    </QueuePreview>
  ),
  focus: (
    <QueuePreview className="atlas-focus-pinned-inset atlas:bg-snow">
      <span
        aria-hidden="true"
        className="atlas:mt-1 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full atlas:bg-cobalt"
      />
      <RowText />
    </QueuePreview>
  ),
  active: (
    <QueuePreview className="atlas:bg-mist">
      <span
        aria-hidden="true"
        className="atlas:mt-1 atlas:size-1.5 atlas:shrink-0 atlas:rounded-full atlas:bg-cobalt"
      />
      <RowText />
    </QueuePreview>
  ),
  selected: (
    <QueuePreview className="atlas:bg-mist">
      <span
        aria-hidden="true"
        className="atlas:h-9 atlas:w-0.5 atlas:shrink-0 atlas:rounded-pill atlas:bg-cobalt"
      />
      <RowText />
    </QueuePreview>
  ),
  disabled: (
    <QueuePreview className="atlas:bg-snow">
      <RowText muted />
    </QueuePreview>
  ),
  loading: (
    <QueuePreview className="atlas:bg-snow">
      <span className="atlas:flex atlas:w-full atlas:flex-col atlas:gap-1.5">
        <span className="atlas:block atlas:h-2.5 atlas:w-16 atlas:animate-pulse atlas:rounded-inline atlas:bg-mist" />
        <span className="atlas:block atlas:h-3 atlas:w-full atlas:animate-pulse atlas:rounded-inline atlas:bg-mist" />
      </span>
    </QueuePreview>
  ),
  invalid: (
    <QueuePreview className="atlas:bg-snow">
      <span className="atlas:flex atlas:min-w-0 atlas:flex-1 atlas:flex-col">
        <span className="atlas:truncate atlas:text-caption atlas:leading-caption atlas:text-smoke">
          1042
        </span>
        <span className="atlas:truncate atlas:text-caption atlas:leading-caption atlas:text-coral">
          Retry
        </span>
      </span>
    </QueuePreview>
  ),
  "read-only": (
    <QueuePreview className="atlas:bg-snow">
      <Lock
        aria-hidden="true"
        strokeWidth={1.5}
        className="atlas:size-3.5 atlas:shrink-0 atlas:text-smoke"
      />
      <RowText />
    </QueuePreview>
  ),
};

const QUEUE_NOTES: Record<StateId, string> = {
  default: "56px, hairline, no fill.",
  hover: "Fog band only.",
  focus: "Pinned. Ring sits inside the row.",
  active: "Pressed, mist fill.",
  selected: "Mist plus 2px cobalt bar.",
  disabled: "Ash text, still legible.",
  loading: "Skeleton keeps the row height.",
  invalid: "Conflict text plus retry.",
  "read-only": "Lock glyph plus label.",
};

function MatrixRow({
  title,
  description,
  previews,
  notes,
}: {
  title: string;
  description: string;
  previews: Record<StateId, ReactNode>;
  notes: Record<StateId, string>;
}) {
  return (
    <div>
      <div className="atlas:mb-3 atlas:flex atlas:flex-wrap atlas:items-baseline atlas:justify-between atlas:gap-x-4 atlas:gap-y-1">
        <h4 className="atlas:text-body atlas:leading-body-tight atlas:font-semibold atlas:text-ink">
          {title}
        </h4>
        <p className="atlas:text-caption atlas:leading-caption atlas:text-smoke">
          {description}
        </p>
      </div>
      <div className="atlas:grid atlas:grid-cols-3 atlas:gap-2 atlas:xl:grid-cols-9">
        {STATE_IDS.map((state) => (
          <Plate key={state} state={state} note={notes[state]}>
            {previews[state]}
          </Plate>
        ))}
      </div>
    </div>
  );
}

export function StateMatrix() {
  return (
    <div className="atlas:space-y-8">
      <MatrixRow
        title="Button"
        description="Primary, unless the state changes the variant."
        previews={BUTTON_PREVIEWS}
        notes={BUTTON_NOTES}
      />
      <MatrixRow
        title="Input"
        description="36px control, 16px value, 6px radius."
        previews={INPUT_PREVIEWS}
        notes={INPUT_NOTES}
      />
      <MatrixRow
        title="QueueRow"
        description="56px at wide widths; two lines below 640px."
        previews={QUEUE_PREVIEWS}
        notes={QUEUE_NOTES}
      />
    </div>
  );
}
