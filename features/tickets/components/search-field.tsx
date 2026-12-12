import { Search } from "lucide-react";
import { cn } from "cn";

type SearchFieldProps = {
  id: string;
  label?: string;
  defaultValue?: string;
  disabledReason?: string;
  className?: string;
};

// Search is a URL-backed control. Until the queue search ships it stays
// visible, read-only, and described rather than silently inert.
export function SearchField({
  id,
  label = "Search tickets",
  defaultValue = "",
  disabledReason,
  className,
}: SearchFieldProps) {
  const reasonId = `${id}-reason`;

  return (
    <div className={cn("relative flex min-w-0 flex-1 items-center", className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
      />
      <input
        id={id}
        type="search"
        aria-label={label}
        placeholder="Search by number or subject"
        defaultValue={defaultValue}
        readOnly={Boolean(disabledReason)}
        aria-disabled={disabledReason ? "true" : undefined}
        aria-describedby={disabledReason ? reasonId : undefined}
        className="h-9 w-full min-w-0 rounded-md border border-input bg-card py-1 pr-3 pl-9 text-sm text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:cursor-not-allowed aria-disabled:border-border aria-disabled:bg-muted aria-disabled:text-disabled [@media(pointer:coarse)]:h-11"
      />
      {disabledReason ? (
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      ) : null}
    </div>
  );
}
