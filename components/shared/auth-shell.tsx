import { cn } from "cn";
import { useTranslations } from "next-intl";
import { TcktrLogo } from "./tcktr-logo";

type AuthShellProps = {
  width?: "card" | "state";
  skipLabel?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

export function AuthShell({
  width = "card",
  skipLabel,
  actions,
  children,
  footer,
  className,
}: AuthShellProps) {
  const t = useTranslations("Common");

  return (
    <main
      className={cn(
        "relative flex min-h-svh w-full flex-col bg-background px-4 py-8 text-foreground md:px-6 md:py-12",
        className,
      )}
    >
      <a
        href="#auth-card"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        {skipLabel ?? t("skipToSignIn")}
      </a>
      {actions ? (
        <div className="absolute top-4 end-4 z-10 flex items-center gap-1 md:top-6 md:end-6">
          {actions}
        </div>
      ) : null}
      <div
        className={cn(
          "m-auto flex w-full flex-col gap-6",
          width === "card" ? "max-w-[400px]" : "max-w-[560px]",
        )}
      >
        <span
          dir="ltr"
          className="inline-flex min-h-11 items-center justify-center self-center p-2"
        >
          <TcktrLogo
            arrangement="horizontal"
            treatment="reverse"
            width={51}
            decorative
            className="hidden h-[22px] w-auto dark:block"
          />
          <TcktrLogo
            arrangement="horizontal"
            treatment="primary"
            width={51}
            decorative
            className="block h-[22px] w-auto dark:hidden"
          />
        </span>
        <div className="flex flex-col">{children}</div>
        {footer ? <div className="flex flex-col gap-2">{footer}</div> : null}
      </div>
    </main>
  );
}
