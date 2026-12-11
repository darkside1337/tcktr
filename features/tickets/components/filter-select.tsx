import { ChevronDown, X } from "lucide-react";
import { cn } from "cn";

type FilterSelectProps = {
  id: string;
  label: string;
  active?: boolean;
  expanded?: boolean;
  disabledReason?: string;
  className?: string;
};

// One preset filter. It is a disclosure, not a native select, because the
// options open in a menu or a phone sheet. With no operation behind it yet it
// stays visible, muted and described.
export function FilterSelect({
  id,
  label,
  active = false,
  expanded = false,
  disabledReason,
  className,
}: FilterSelectProps) {
  const reasonId = `${id}-reason`;

  return (
    <>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-disabled={disabledReason ? "true" : undefined}
        aria-describedby={disabledReason ? reasonId : undefined}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-control bg-card px-4 text-[13px] leading-5 font-medium whitespace-nowrap text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11",
          active && "border-foreground bg-secondary",
          disabledReason &&
            "cursor-not-allowed border-border bg-muted text-disabled",
          className,
        )}
      >
        <span>{label}</span>
        {active ? (
          <X aria-hidden="true" className="size-3 text-muted-foreground" />
        ) : (
          <ChevronDown
            aria-hidden="true"
            className="size-3 text-muted-foreground"
          />
        )}
      </button>
      {disabledReason ? (
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      ) : null}
    </>
  );
}

type FilterOptionProps = {
  id: string;
  label: string;
  disabledReason?: string;
  describedBy?: string;
  className?: string;
};

// One choice inside the phone filter sheet. It keeps the frame's grouped
// presentation (a bordered option in a two-column group) and stays described
// and inert until the queue search ships.
export function FilterOption({
  id,
  label,
  disabledReason,
  describedBy,
  className,
}: FilterOptionProps) {
  const reasonId = `${id}-reason`;
  const description = disabledReason ? (describedBy ?? reasonId) : undefined;

  return (
    <>
      <button
        id={id}
        type="button"
        aria-pressed="false"
        aria-disabled={disabledReason ? "true" : undefined}
        aria-describedby={description}
        className={cn(
          "flex h-11 min-w-0 items-center gap-2 rounded-md border border-control px-2 text-left text-[13px] leading-5 font-medium whitespace-nowrap text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          disabledReason && "cursor-not-allowed border-border text-disabled",
          className,
        )}
      >
        <span className="min-w-0 truncate">{label}</span>
      </button>
      {disabledReason && !describedBy ? (
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      ) : null}
    </>
  );
}
