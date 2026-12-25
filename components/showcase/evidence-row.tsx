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
        "grid grid-cols-[104px_minmax(0,1fr)_auto] items-baseline gap-2 text-[13px] leading-5 text-on-surface",
        className,
      )}
    >
      <span className="text-on-surface-variant">{source}</span>
      <span>{detail}</span>
      <span className="whitespace-nowrap text-on-surface-variant">{when}</span>
    </li>
  );
}
