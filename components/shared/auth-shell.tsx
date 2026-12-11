import { cn } from "cn";
import { TcktrLogo } from "./tcktr-logo";

type AuthShellProps = {
  width?: "card" | "state";
  skipLabel?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

export function AuthShell({
  width = "card",
  skipLabel = "Skip to sign-in",
  children,
  footer,
  className,
}: AuthShellProps) {
  return (
    <main
      className={cn(
        "flex min-h-svh w-full flex-col bg-background px-4 py-8 text-foreground md:px-6 md:py-12",
        className,
      )}
    >
      <a
        href="#auth-card"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        {skipLabel}
      </a>
      <div
        className={cn(
          "m-auto flex w-full flex-col gap-6",
          width === "card" ? "max-w-[400px]" : "max-w-[560px]",
        )}
      >
        <span className="inline-flex min-h-11 items-center justify-center self-center p-2">
          <TcktrLogo
            arrangement="horizontal"
            treatment="reverse"
            width={51}
            decorative
            className="h-[22px] w-auto"
          />
        </span>
        <div className="flex flex-col">{children}</div>
        {footer ? <div className="flex flex-col gap-2">{footer}</div> : null}
      </div>
    </main>
  );
}
