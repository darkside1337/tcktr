import { Lock } from "lucide-react";
import { cn } from "cn";
import { formatRelativeTime } from "../../../lib/time/relative-time";
import { AttachmentRow } from "../../attachments/components/attachment-row";
import type { PublicMessage, ThreadMessage } from "../queries";

type MessageEntryProps = {
  message: PublicMessage | ThreadMessage;
};

function isInternal(
  message: PublicMessage | ThreadMessage,
): message is ThreadMessage {
  return "visibility" in message && message.visibility === "internal";
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

// One message in a thread: a detached row, not a bordered list item. Public
// entries are a 32px avatar, the author and a relative time over a body at the
// 660px measure. Internal notes keep the Copy contract's label, cap and lock
// glyph inside an inset muted bubble, with the author still in the time line.
// The stream container owns the gap between entries.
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
        "outline-none",
        internal && "rounded-xl bg-surface-container p-4",
      )}
    >
      <div className="flex items-start gap-3">
        {internal ? (
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container">
            <Lock
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-3.5 text-muted-foreground"
            />
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
          >
            {initials(author)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[13px] leading-5 font-medium text-foreground">
              {author}
            </span>
            {internal ? (
              <>
                <span className="text-[13px] leading-5 font-medium text-foreground">
                  Internal note
                </span>
                <span className="text-[13px] leading-5 text-muted-foreground">
                  Only staff can see this
                </span>
              </>
            ) : null}
            <time
              dateTime={message.createdAt}
              className="ml-auto text-[13px] leading-5 tabular-nums text-muted-foreground"
            >
              {formatRelativeTime(message.createdAt)}
            </time>
          </div>
          <p className="mt-2 max-w-[660px] text-base leading-[1.65] whitespace-pre-wrap text-foreground">
            {message.body}
          </p>
          {message.attachments.length > 0 ? (
            <ul
              data-attachment-list
              className="m-0 mt-3 flex max-w-[660px] list-none flex-col items-start gap-2 p-0"
            >
              {message.attachments.map((attachment) => (
                <li key={attachment.id} className="min-w-0 max-w-full">
                  <AttachmentRow attachment={attachment} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  );
}
