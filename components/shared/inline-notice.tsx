import { cn } from "cn";

export type InlineNoticeTone = "error" | "warning" | "success";

export type InlineNoticeProps = {
  tone?: InlineNoticeTone;
  title: string;
  children?: React.ReactNode;
  className?: string;
  /**
   * Warning-panel treatment (surface fill, 12px radius) regardless of tone.
   * Tones and roles are unchanged: `error` still reads `role="alert"`,
   * `warning`/`success` still read `role="status"`.
   */
  panel?: boolean;
  /**
   * Action rendered below the body copy inside the notice (for a panel, the
   * conflict surface's solid primary, e.g. a `buttonVariants()` link or a
   * primary `Button`). Omit for the plain run-in/panel notice.
   */
  action?: React.ReactNode;
};

export function AlertGlyph({ className }: { className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 2.75 14.25 13H1.75L8 2.75Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path
        d="M8 6.25v3"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
    </svg>
  );
}

function CheckGlyph() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.25" />
      <path
        d="M5 8.25 7.1 10.35 11 6.4"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function InlineNotice({
  tone = "error",
  title,
  children,
  className,
  panel = false,
  action,
}: InlineNoticeProps) {
  const isError = tone === "error";
  // A panel/action can carry block layout and an interactive action, so it
  // renders a div; the plain notice keeps its existing <p> element.
  const Root = panel || action ? "div" : "p";

  return (
    <Root
      role={isError ? "alert" : "status"}
      data-tone={tone}
      className={cn(
        "flex w-full items-start gap-2 text-base leading-[1.65] text-muted-foreground",
        !isError && "rounded-lg bg-muted px-4 py-2",
        panel && "rounded-xl bg-muted px-4 py-3",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "mt-[calc((1.65-1)*16px/2)] inline-flex shrink-0",
          tone === "error" && "text-error",
          tone === "warning" && "text-muted-foreground",
          tone === "success" && "text-success",
        )}
      >
        {tone === "success" ? <CheckGlyph /> : <AlertGlyph />}
      </span>
      <span className="min-w-0 flex-1">
        <span
          dir="auto"
          className={cn(
            "block font-medium",
            tone === "success" && "text-success",
            tone === "warning" && "text-muted-foreground",
            tone === "error" && "text-foreground",
          )}
        >
          {title}
        </span>
        {children ? <span>{children}</span> : null}
        {action ? <span className="mt-3 flex flex-wrap">{action}</span> : null}
      </span>
    </Root>
  );
}
