import Link from "next/link";
import { Bell, CircleDot, MessageSquare, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "cn";
import { AutoIsolate } from "@/lib/i18n/bidi";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  notificationTitleKind,
  notificationTitleText,
  type NotificationKind,
} from "@/features/notifications/domain";
import type { NotificationDto } from "@/features/notifications/queries";

const TYPE_GLYPHS: Record<NotificationKind, typeof Bell> = {
  "ticket.assigned": UserRound,
  "ticket.reply_public_customer": MessageSquare,
  "ticket.reply_public_staff": MessageSquare,
  "ticket.status_changed": CircleDot,
};

type NotificationItemProps = {
  notification: NotificationDto;
  onSelect?: (id: string) => void;
  className?: string;
};

// One P-18 alert: the whole 64px row is the anchor. The structured type only
// chooses a glyph and a catalog title; an unknown historical value falls back
// to the bell and the generic title, and the raw stored type is never shown.
export function NotificationItem({
  notification,
  onSelect,
  className,
}: NotificationItemProps) {
  const t = useTranslations("Notifications");
  const common = useTranslations("Common");
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const unread = notification.readAt === null;
  const kind = notificationTitleKind(notification.type);
  const Glyph = kind === "generic" ? Bell : TYPE_GLYPHS[kind];
  const title = notificationTitleText(t, notification, rtl);
  const createdAt = formatRelativeTimeLabel(
    notification.createdAt,
    common("relativeTime.justNow"),
    locale,
  );

  return (
    <li>
      <Link
        href={notification.href}
        data-notification-id={notification.id}
        data-notification-kind={kind}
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
            <span className="truncate">
              {rtl ? (
                <AutoIsolate>{notification.organizationName}</AutoIsolate>
              ) : (
                notification.organizationName
              )}
            </span>
            <span aria-hidden="true">·</span>
            <time
              dateTime={notification.createdAt}
              className="shrink-0 tabular-nums whitespace-nowrap"
            >
              {createdAt}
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
            {title}
          </span>
          {unread ? <span className="sr-only">{t("item.unread")}</span> : null}
        </span>
      </Link>
    </li>
  );
}
