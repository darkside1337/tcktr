import { cn } from "cn";

type AuthCardProps = {
  title: React.ReactNode;
  lead: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

export function AuthCard({
  title,
  lead,
  children,
  footer,
  className,
}: AuthCardProps) {
  return (
    <section
      id="auth-card"
      tabIndex={-1}
      aria-labelledby="auth-card-title"
      className={cn(
        "flex w-full flex-col gap-4 rounded-lg border border-border bg-card p-6 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      <h1
        id="auth-card-title"
        dir="auto"
        className="text-[22px] leading-[30px] font-semibold text-foreground"
      >
        {title}
      </h1>
      <p dir="auto" className="text-base leading-[1.65] text-muted-foreground">
        {lead}
      </p>
      {children ? (
        <div className="mt-2 flex flex-col gap-6">{children}</div>
      ) : null}
      {footer ? <div className="flex flex-col gap-2">{footer}</div> : null}
    </section>
  );
}
