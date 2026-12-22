import { Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "cn";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { directionForIntlLocale } from "@/lib/i18n/locale";
import { AttachmentRow } from "@/features/attachments/components/attachment-row";
import type {
  PublicMessage,
  ThreadMessage,
} from "@/features/conversations/queries";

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
// 660px measure. Internal notes sit in an inset muted bubble with the lock
// glyph inline before the author (no avatar lane) and the staff-only cap,
// long on wider viewports and short on phone. The stream container owns the
// gap between entries.
export function MessageEntry({ message }: MessageEntryProps) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = directionForIntlLocale(locale) === "rtl";
  const internal = isInternal(message);
  const author = message.author.isDeleted
    ? t("Conversations.thread.deletedUser")
    : message.author.displayName;
  const createdAt = formatRelativeTimeLabel(
    message.createdAt,
    t("Common.relativeTime.justNow"),
    locale,
  );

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
        {internal ? null : (
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
          >
            {initials(author)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {internal ? (
              <span className="inline-flex items-center gap-1.5">
                <Lock
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
                <span
                  dir={rtl ? "auto" : undefined}
                  className="text-[13px] leading-5 font-medium text-foreground [unicode-bidi:isolate]"
                >
                  {author}
                </span>
              </span>
            ) : (
              <span
                dir={rtl ? "auto" : undefined}
                className="text-[13px] leading-5 font-medium text-foreground [unicode-bidi:isolate]"
              >
                {author}
              </span>
            )}
            {internal ? (
              <>
                <span className="text-[13px] leading-5 text-muted-foreground max-md:hidden">
                  {t("Conversations.thread.staffOnly")}
                </span>
                <span className="text-[13px] leading-5 text-muted-foreground md:hidden">
                  {t("Conversations.thread.staffOnlyShort")}
                </span>
              </>
            ) : null}
            <time
              dateTime={message.createdAt}
              className="ms-auto text-[13px] leading-5 tabular-nums text-muted-foreground"
            >
              {createdAt}
            </time>
          </div>
          <p
            dir={rtl ? "auto" : undefined}
            className="mt-2 max-w-[660px] text-base leading-[1.65] whitespace-pre-wrap text-foreground [unicode-bidi:isolate]"
          >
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
