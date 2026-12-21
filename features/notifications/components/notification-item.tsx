import Link from "next/link";
import { Bell, CircleDot, MessageSquare, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { formatRelativeTime } from "@/lib/time/relative-time";
import type { NotificationDto } from "@/features/notifications/queries";

const TYPE_GLYPHS: Record<string, typeof Bell> = {
  "ticket.assigned": UserRound,
  "ticket.reply_public_customer": MessageSquare,
  "ticket.reply_public_staff": MessageSquare,
  "ticket.status_changed": CircleDot,
};

function hasGlyph(type: string): boolean {
  return Object.hasOwn(TYPE_GLYPHS, type);
}

type NotificationItemProps = {
  notification: NotificationDto;
  onSelect?: (id: string) => void;
  className?: string;
};

// One P-18 alert: the whole 64px row is the anchor. The type only chooses a
// glyph; an unknown historical value falls back to the bell, and the server
// title is always plain text, never HTML.
export function NotificationItem({
  notification,
  onSelect,
  className,
}: NotificationItemProps) {
  const t = useTranslations("Notifications.item");
  const unread = notification.readAt === null;
  const knownType = hasGlyph(notification.type);
  const Glyph = knownType ? TYPE_GLYPHS[notification.type] : Bell;

  return (
    <li>
      <Link
        href={notification.href}
        data-notification-id={notification.id}
        data-notification-kind={knownType ? notification.type : "generic"}
        data-unread={unread ? "true" : "false"}
        onClick={onSelect ? () => onSelect(notification.id) : undefined}
        className={cn(
          "flex min-h-16 w-full items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          className,
        )}
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-muted-foreground"
        >
          <Glyph className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
            <span className="truncate">{notification.organizationName}</span>
            <span aria-hidden="true">·</span>
            <time
              dateTime={notification.createdAt}
              className="shrink-0 tabular-nums whitespace-nowrap"
            >
              {formatRelativeTime(notification.createdAt)}
            </time>
            {unread ? (
              <span
                data-unread-dot
                aria-hidden="true"
                className="ms-auto size-2 shrink-0 rounded-full bg-focus"
              />
            ) : null}
          </span>
          <span
            data-notification-title
            className={cn(
              "truncate text-sm leading-5",
              unread ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {notification.title}
          </span>
          {unread ? <span className="sr-only">{t("unread")}</span> : null}
        </span>
      </Link>
    </li>
  );
}
