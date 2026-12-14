import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import type { TicketMutationNotice, TicketStatus } from "../../tickets/schemas";
import { MutationNotice } from "./ticket-mutation-notice";

// P-10's status select. It is the pure half: options, the notices and the
// polite status, with no hooks, no state and no server action.
// StatusControlLive supplies the controlled value and the submission rules.
const CONTROL =
  "h-9 w-full min-w-0 appearance-none rounded-md border border-control bg-card px-2 pr-8 text-[13px] leading-5 font-medium text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:h-11";

export type StatusOption = { value: TicketStatus; label: string };

export type StatusControlProps = {
  idPrefix: string;
  value: TicketStatus;
  options: StatusOption[];
  pending?: boolean;
  error?: TicketMutationNotice | null;
  reviewHref: string;
  signInHref: string;
  announcement?: string;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: (event: FocusEvent<HTMLSelectElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLSelectElement>) => void;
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
      <div className="relative flex w-full items-center">
        <select
          name="status"
          aria-labelledby={`${idPrefix}-status-label`}
          aria-busy={pending || undefined}
          disabled={conflict || undefined}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className={CONTROL}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 size-3 text-muted-foreground"
        />
      </div>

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
