import type { PublicMessage } from "../queries";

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

// One public message in the customer's thread. The body keeps its typed line
// breaks at the 660 measure; there is no attachment placeholder in S-03.
export function MessageEntry({ message }: { message: PublicMessage }) {
  const author = message.author.isDeleted
    ? "Deleted User"
    : message.author.displayName;

  return (
    <li
      data-message-entry
      className="border-b border-border px-4 py-4 last:border-b-0 md:px-5 md:py-5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-[13px] leading-5 font-medium text-foreground">
          {author}
        </span>
        <time
          dateTime={message.createdAt}
          className="ml-auto text-[13px] leading-5 tabular-nums text-muted-foreground"
        >
          {formatDateTime(message.createdAt)}
        </time>
      </div>
      <p className="mt-2 max-w-[660px] text-base leading-[1.65] whitespace-pre-wrap text-foreground">
        {message.body}
      </p>
    </li>
  );
}
