import { cn } from "cn";

export type EvidenceRowProps = {
  /** Where the evidence appears: Ticket history, Conversation or Internal note. */
  source: string;
  /** Event sentence. */
  detail: string;
  /** Relative time. */
  when: string;
  className?: string;
};

export function EvidenceRow({
  source,
  detail,
  when,
  className,
}: EvidenceRowProps) {
  return (
    <li
      className={cn(
        "grid grid-cols-[104px_minmax(0,1fr)_auto] items-baseline gap-2 text-[13px] leading-5 text-on-surface max-[720px]:grid-cols-[minmax(0,1fr)_auto] max-[720px]:gap-x-3 max-[720px]:gap-y-1",
        className,
      )}
    >
      <span className="text-on-surface-variant max-[720px]:col-start-1 max-[720px]:row-start-1">
        {source}
      </span>
      <span className="max-[720px]:col-span-2 max-[720px]:col-start-1 max-[720px]:row-start-2">
        {detail}
      </span>
      <span className="whitespace-nowrap text-on-surface-variant max-[720px]:col-start-2 max-[720px]:row-start-1 max-[720px]:text-end">
        {when}
      </span>
    </li>
  );
}
