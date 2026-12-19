import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import type {
  TicketMutationNotice,
  TicketPriority,
} from "@/features/tickets/schemas";
import { DetailChoice, DetailChoiceGroup } from "./detail-choice";
import { MutationNotice } from "./ticket-mutation-notice";

// P-10's priority radiogroup. It is the pure half: tiles, the closed reason,
// the notices and the polite status, with no hooks, no state and no server
// action. PriorityControlLive supplies the controlled value and the
// submission rules.
export type PriorityOption = {
  value: TicketPriority;
  label: string;
  disabled?: boolean;
};

export type PriorityControlProps = {
  idPrefix: string;
  value: TicketPriority;
  options: PriorityOption[];
  closedReason?: string;
  pending?: boolean;
  error?: TicketMutationNotice | null;
  reviewHref: string;
  signInHref: string;
  announcement?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
};

export function PriorityControl({
  idPrefix,
  value,
  options,
  closedReason,
  pending = false,
  error = null,
  reviewHref,
  signInHref,
  announcement = "",
  onChange,
  onBlur,
  onKeyDown,
}: PriorityControlProps) {
  const closed = Boolean(closedReason);
  const conflict = error?.action === "review-latest";
  const held = closed || conflict;
  const reasonId = `${idPrefix}-priority-reason`;

  return (
    <div data-priority-control>
      <DetailChoiceGroup
        field="priority"
        labelledBy={`${idPrefix}-priority-label`}
        describedBy={closed ? reasonId : undefined}
        pending={pending}
      >
        {options.map((option) => (
          <DetailChoice
            key={option.value}
            name="priority"
            value={option.value}
            label={option.label}
            checked={option.value === value}
            disabled={held || option.disabled}
            describedBy={closed ? reasonId : undefined}
            onChange={onChange}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        ))}
      </DetailChoiceGroup>

      {closed ? (
        <p
          id={reasonId}
          className="mt-1 text-[13px] leading-5 text-muted-foreground"
        >
          {closedReason}
        </p>
      ) : null}

      {error ? (
        <div className="mt-2">
          <MutationNotice
            notice={error}
            reviewHref={reviewHref}
            signInHref={signInHref}
            reviewAttribute="data-priority-review"
          />
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
