import { cn } from "cn";

type PageHeaderProps = {
  title: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  // Keeps a short primary action beside the title at phone widths instead of
  // stacking it as a full-width bar; desktop placement is unchanged.
  compactAction?: boolean;
};

// The screen title band: heading, supporting count and one action slot. It is
// presentation only; the page owns the action's behaviour.
export function PageHeader({
  title,
  meta,
  actions,
  className,
  compactAction = false,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        compactAction
          ? "flex w-full items-center justify-between gap-4 md:items-end md:gap-6"
          : "flex w-full flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-6",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
          {title}
        </h1>
        {meta ? (
          <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
            {meta}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div
          className={cn(
            "flex items-center gap-2",
            compactAction ? "shrink-0" : "w-full md:w-auto md:flex-none",
          )}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}
