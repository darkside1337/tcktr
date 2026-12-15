import type { ChangeEvent, FocusEvent, KeyboardEvent, ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "cn";

// One 44px radiogroup tile in the Ticket details sheet/panel and in the
// desktop rail's expanded editor. The label wraps the radio input: the
// checked tile takes the secondary fill with an on-surface border and a
// trailing tick, and a disabled tile (an illegal status transition, a held
// priority on a closed ticket, an ineligible current assignee) can never be
// submitted. Pure presentational half: no hooks, no state, no server action.
export type DetailChoiceProps = {
  name: string;
  value: string;
  label: string;
  checked?: boolean;
  disabled?: boolean;
  leading?: ReactNode;
  describedBy?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
};

const TILE =
  "flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 text-[13px] leading-5 font-medium transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring";

export function DetailChoice({
  name,
  value,
  label,
  checked = false,
  disabled = false,
  leading,
  describedBy,
  onChange,
  onBlur,
  onKeyDown,
}: DetailChoiceProps) {
  return (
    <label
      data-detail-choice
      data-checked={checked || undefined}
      className={cn(
        TILE,
        disabled
          ? "cursor-not-allowed border-border bg-card text-disabled"
          : checked
            ? "cursor-pointer border-on-surface bg-secondary text-foreground"
            : "cursor-pointer border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled || undefined}
        aria-describedby={describedBy}
        onChange={onChange}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        className="sr-only"
      />
      {leading}
      <span data-detail-choice-label className="min-w-0 flex-1 break-words">
        {label}
      </span>
      {checked ? (
        <Check aria-hidden="true" className="size-4 shrink-0" />
      ) : null}
    </label>
  );
}

// The shared 2-column radiogroup surface every detail editor renders into.
// The caption named by `labelledBy` (owned by the body fact) names the group.
export type DetailChoiceGroupProps = {
  field: string;
  labelledBy: string;
  describedBy?: string;
  pending?: boolean;
  children: ReactNode;
};

export function DetailChoiceGroup({
  field,
  labelledBy,
  describedBy,
  pending = false,
  children,
}: DetailChoiceGroupProps) {
  return (
    <div
      role="radiogroup"
      data-detail-radiogroup={field}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-busy={pending || undefined}
      className="grid grid-cols-2 gap-2"
    >
      {children}
    </div>
  );
}
