import { cn } from "cn";

export type ProofItemProps = {
  /** Short heading. */
  title: string;
  /** Supporting sentence. */
  body: string;
  className?: string;
};

export function ProofItem({ title, body, className }: ProofItemProps) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <h2 className="m-0 text-base leading-6 font-semibold text-on-surface">
        {title}
      </h2>
      <p className="m-0 max-w-[34ch] text-[13px] leading-5 text-on-surface-variant">
        {body}
      </p>
    </div>
  );
}
