import { cn } from "cn";

export type TourStopProps = {
  /** Step number, e.g. 01. */
  num: string;
  /** Text before the emphasised phrase. */
  lead: string;
  /** Emphasised phrase. */
  strong: string;
  /** Text after the emphasised phrase. */
  tail: string;
  className?: string;
};

export function TourStop({
  num,
  lead,
  strong,
  tail,
  className,
}: TourStopProps) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-[13px] leading-5 font-medium text-focus tabular-nums">
        {num}
      </span>
      <p className="m-0 text-[13px] leading-5 text-on-surface-variant">
        <span>{lead}</span>
        <strong className="font-medium text-on-surface">{strong}</strong>
        <span>{tail}</span>
      </p>
    </div>
  );
}
