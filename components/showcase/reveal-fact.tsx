import { cn } from "cn";

export type RevealFactProps = {
  /** Fact label, e.g. Filtered by row-level security. */
  label: string;
  /** Fact value. */
  value: string;
  className?: string;
};

export function RevealFact({ label, value, className }: RevealFactProps) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-[13px] leading-5 font-medium text-on-surface-variant">
        {label}
      </span>
      <span className="text-base leading-6 text-on-surface">{value}</span>
    </div>
  );
}
