import { cn } from "cn";

export type DoneStepProps = {
  /** Step text; past-tense when done, instruction/pending when not. */
  label: string;
  /** Completion state; pending renders a hollow neutral circle. */
  done?: boolean;
  /** Visible state word, e.g. Done, Pending or Waiting for Maya's tour reply. */
  statusLabel?: string;
  className?: string;
};

export function DoneStep({
  label,
  done = true,
  statusLabel,
  className,
}: DoneStepProps) {
  return (
    <li
      aria-label={statusLabel ? `${label}: ${statusLabel}` : undefined}
      className={cn(
        "inline-flex items-center gap-1 text-[13px] leading-5 text-on-surface",
        className,
      )}
    >
      {done ? (
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          className="size-4 flex-none text-success"
        >
          <circle
            cx="8"
            cy="8"
            r="6.25"
            stroke="currentColor"
            strokeWidth="1.25"
          />
          <path
            d="m5.25 8.1 1.85 1.85 3.65-4"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          className="size-4 flex-none text-on-surface-variant"
        >
          <circle
            cx="8"
            cy="8"
            r="6.25"
            stroke="currentColor"
            strokeWidth="1.25"
          />
        </svg>
      )}
      <span>
        {label}
        {statusLabel ? ` · ${statusLabel}` : null}
      </span>
    </li>
  );
}
