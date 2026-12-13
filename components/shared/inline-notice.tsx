import { cn } from "cn";

export type InlineNoticeTone = "error" | "warning" | "success";

type InlineNoticeProps = {
  tone?: InlineNoticeTone;
  title: string;
  children?: React.ReactNode;
  className?: string;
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
}: InlineNoticeProps) {
  const isError = tone === "error";

  return (
    <p
      role={isError ? "alert" : "status"}
      data-tone={tone}
      className={cn(
        "flex w-full items-start gap-2 text-base leading-[1.65] text-muted-foreground",
        !isError && "rounded-lg bg-muted px-4 py-2",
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
      <span className="min-w-0">
        <span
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
      </span>
    </p>
  );
}
