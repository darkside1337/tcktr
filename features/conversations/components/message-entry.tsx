import { Lock } from "lucide-react";
import { cn } from "cn";
import type { PublicMessage, ThreadMessage } from "../queries";

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(new Date(value));
}

type MessageEntryProps = {
  message: PublicMessage | ThreadMessage;
};

function isInternal(
  message: PublicMessage | ThreadMessage,
): message is ThreadMessage {
  return "visibility" in message && message.visibility === "internal";
}

// One message in a thread. Public entries keep the customer rendering; internal
// notes add three signals before colour: the "Internal note" label, the
// "Only staff can see this" cap, the lock glyph and the muted surface.
export function MessageEntry({ message }: MessageEntryProps) {
  const internal = isInternal(message);
  const author = message.author.isDeleted
    ? "Deleted User"
    : message.author.displayName;

  return (
    <li
      data-message-entry
      data-visibility={internal ? "internal" : "public"}
      tabIndex={-1}
      className={cn(
        "border-b border-border px-4 py-4 outline-none last:border-b-0 md:px-5 md:py-5",
        internal && "bg-muted",
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {internal ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] leading-5 font-medium text-foreground">
            <Lock aria-hidden="true" strokeWidth={1.5} className="size-3.5" />
            Internal note
          </span>
        ) : (
          <span className="text-[13px] leading-5 font-medium text-foreground">
            {author}
          </span>
        )}
        {internal ? (
          <span className="text-[13px] leading-5 text-muted-foreground">
            Only staff can see this
          </span>
        ) : null}
        <time
          dateTime={message.createdAt}
          className="ml-auto text-[13px] leading-5 tabular-nums text-muted-foreground"
        >
          {internal ? `${author} · ` : null}
          {formatDateTime(message.createdAt)}
        </time>
      </div>
      <p className="mt-2 max-w-[660px] text-base leading-[1.65] whitespace-pre-wrap text-foreground">
        {message.body}
      </p>
    </li>
  );
}
