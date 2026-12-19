import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import type {
  TicketMutationNotice,
  TicketStatus,
} from "@/features/tickets/schemas";
import { DetailChoice, DetailChoiceGroup } from "./detail-choice";
import { MutationNotice } from "./ticket-mutation-notice";

// P-10's status radiogroup. It is the pure half: tiles, the notices and the
// polite status, with no hooks, no state and no server action.
// StatusControlLive supplies the controlled value and the submission rules.
// The caller renders all five statuses and marks every tile the SPEC table
// forbids from the current status disabled.
export type StatusOption = {
  value: TicketStatus;
  label: string;
  disabled?: boolean;
};

export type StatusControlProps = {
  idPrefix: string;
  value: TicketStatus;
  options: StatusOption[];
  pending?: boolean;
  error?: TicketMutationNotice | null;
  reviewHref: string;
  signInHref: string;
  announcement?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
};

export function StatusControl({
  idPrefix,
  value,
  options,
  pending = false,
  error = null,
  reviewHref,
  signInHref,
  announcement = "",
  onChange,
  onBlur,
  onKeyDown,
}: StatusControlProps) {
  const conflict = error?.action === "review-latest";

  return (
    <div data-status-control>
      <DetailChoiceGroup
        field="status"
        labelledBy={`${idPrefix}-status-label`}
        pending={pending}
      >
        {options.map((option) => (
          <DetailChoice
            key={option.value}
            name="status"
            value={option.value}
            label={option.label}
            checked={option.value === value}
            disabled={conflict || option.disabled}
            onChange={onChange}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        ))}
      </DetailChoiceGroup>

      {error ? (
        <div className="mt-2">
          <MutationNotice
            notice={error}
            reviewHref={reviewHref}
            signInHref={signInHref}
            reviewAttribute="data-status-review"
          />
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
