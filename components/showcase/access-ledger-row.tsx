import { cn } from "cn";

export type AccessLedgerRowProps = {
  /** Shows the lock glyph beside the note for the withheld customer line. */
  withheld?: boolean;
  /** Two-letter monogram. */
  initials: string;
  /** Person name. */
  name: string;
  /** Organisation role. */
  role: string;
  /** What this role can see. */
  sees: string;
  /** Secondary visibility line. */
  note: string;
  className?: string;
};

export function AccessLedgerRow({
  withheld = false,
  initials,
  name,
  role,
  sees,
  note,
  className,
}: AccessLedgerRowProps) {
  return (
    <li
      data-withheld={withheld ? "true" : "false"}
      className={cn(
        "grid grid-cols-1 items-start gap-2 border-t border-border py-4 pe-6 max-[720px]:pe-4 min-[720px]:grid-cols-[150px_minmax(0,1fr)] min-[720px]:gap-4",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-flex size-8 flex-none items-center justify-center rounded-full bg-surface-container text-[13px] leading-none font-medium text-on-surface"
        >
          {initials}
        </span>
        <div>
          <p className="m-0 text-[13px] leading-5 font-medium whitespace-nowrap">
            {name}
          </p>
          <p className="m-0 text-[13px] leading-5 text-on-surface-variant">
            {role}
          </p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="m-0 text-base leading-6">{sees}</p>
        <p className="m-0 flex items-center gap-1 text-[13px] leading-5 text-on-surface-variant">
          {withheld ? (
            <svg
              aria-hidden="true"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              className="size-3 flex-none"
            >
              <rect
                x="2.25"
                y="5.25"
                width="7.5"
                height="5"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.1"
              />
              <path
                d="M4 5.25V4a2 2 0 0 1 4 0v1.25"
                stroke="currentColor"
                strokeWidth="1.1"
              />
            </svg>
          ) : null}
          <span>{note}</span>
        </p>
      </div>
    </li>
  );
}
