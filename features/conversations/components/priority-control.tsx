import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import type {
  TicketMutationNotice,
  TicketPriority,
} from "../../tickets/schemas";

// P-10's priority select. It is the pure half: options, the closed reason, the
// notices and the polite status, with no hooks, no state and no server action.
// PriorityControlLive supplies the controlled value and the submission rules.
const CONTROL =
  "h-9 w-full min-w-0 appearance-none rounded-md border border-control bg-card px-2 pr-8 text-[13px] leading-5 font-medium text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:h-11";

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export type PriorityOption = { value: TicketPriority; label: string };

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
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: (event: FocusEvent<HTMLSelectElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLSelectElement>) => void;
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

  return (
    <div data-priority-control>
      <div className="relative flex w-full items-center">
        <select
          name="priority"
          aria-labelledby={`${idPrefix}-priority-label`}
          aria-describedby={closed ? `${idPrefix}-priority-reason` : undefined}
          aria-busy={pending || undefined}
          disabled={closed || conflict || undefined}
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

      {closed ? (
        <p
          id={`${idPrefix}-priority-reason`}
          className="mt-1 text-[13px] leading-5 text-muted-foreground"
        >
          {closedReason}
        </p>
      ) : null}

      {error ? (
        <div className="mt-2">
          <InlineNotice title={error.title}>
            {error.body ? `${error.body} ` : null}
            {error.action === "review-latest" ? (
              <a data-priority-review href={reviewHref} className={NOTICE_LINK}>
                Review the latest
              </a>
            ) : null}
            {error.action === "sign-in" ? (
              <a href={signInHref} className={NOTICE_LINK}>
                Sign in
              </a>
            ) : null}
          </InlineNotice>
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
