import { cn } from "cn";

type PageHeaderProps = {
  title: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
};

// The screen title band: heading, supporting count and one action slot. It is
// presentation only; the page owns the action's behaviour.
export function PageHeader({
  title,
  meta,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex w-full flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-6",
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
        <div className="flex w-full items-center gap-2 md:w-auto md:flex-none">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
