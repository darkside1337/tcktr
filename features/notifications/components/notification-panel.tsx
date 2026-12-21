import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { InlineNotice } from "@/components/shared/inline-notice";
import { QuietAction } from "@/components/shared/quiet-action";
import { Button } from "@/components/ui/button";
import type { NotificationDto } from "@/features/notifications/queries";
import { NotificationItem } from "./notification-item";

export type NotificationPanelStatus = "loading" | "ready" | "error";

type NotificationPanelProps = {
  // The shell supplies its own title primitive so the popover and the sheet
  // keep their own accessibility wiring around one shared body.
  title: React.ReactNode;
  notifications: readonly NotificationDto[];
  unreadCount: number;
  status: NotificationPanelStatus;
  // Mark-all is organisation-scoped and only rendered inside /o/[orgSlug].
  canMarkAll?: boolean;
  markingAll?: boolean;
  onMarkAll?: () => void;
  onRetry?: () => void;
  onSelect?: (id: string) => void;
  // The sheet's close control sits in the same header row.
  headerAside?: React.ReactNode;
  className?: string;
};

function LoadingRows() {
  const t = useTranslations("Notifications.panel");

  return (
    <>
      <div aria-hidden="true" className="flex flex-col gap-1">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex min-h-16 items-center gap-3 px-2 py-2">
            <span className="size-8 shrink-0 rounded-full bg-surface-container" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="h-3 w-2/3 rounded-full bg-surface-container" />
              <span className="h-3 w-1/2 rounded-full bg-surface-container" />
            </span>
          </div>
        ))}
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {t("loading")}
      </span>
    </>
  );
}

// The shared P-18 content: one panel in two shells. It owns copy and state
// rendering; the shell owns the surface, focus and open state.
export function NotificationPanel({
  title,
  notifications,
  unreadCount,
  status,
  canMarkAll = false,
  markingAll = false,
  onMarkAll,
  onRetry,
  onSelect,
  headerAside,
  className,
}: NotificationPanelProps) {
  const t = useTranslations("Notifications.panel");
  const meta =
    unreadCount > 0 ? t("meta.unread", { count: unreadCount }) : t("meta.none");
  const showMarkAll = canMarkAll && unreadCount > 0;

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <header className="flex items-start justify-between gap-2 px-2 pt-2">
        <div className="flex min-w-0 flex-col">
          {title}
          <p
            data-notification-meta
            className="text-[13px] leading-5 text-muted-foreground"
          >
            {meta}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {showMarkAll ? (
            <QuietAction onClick={onMarkAll} disabled={markingAll}>
              {t("markAll")}
            </QuietAction>
          ) : null}
          {headerAside}
        </div>
      </header>

      <section
        aria-label={t("alerts")}
        aria-busy={status === "loading" ? true : undefined}
        className="min-h-0 flex-1 overflow-y-auto px-1 py-1"
      >
        {status === "loading" ? <LoadingRows /> : null}
        {status === "error" ? (
          <InlineNotice
            className="mx-1 my-1"
            title={t("error.title")}
            action={
              <Button variant="secondary" size="sm" onClick={onRetry}>
                {t("error.retry")}
              </Button>
            }
          >
            {t("error.body")}
          </InlineNotice>
        ) : null}
        {notifications.length > 0 ? (
          <ul className="flex flex-col">
            {notifications.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onSelect={onSelect}
              />
            ))}
          </ul>
        ) : null}
        {status === "ready" && notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
            <Bell
              aria-hidden="true"
              className="mb-1 size-5 text-muted-foreground"
            />
            <p className="text-sm leading-5 font-medium text-foreground">
              {t("empty.title")}
            </p>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {t("empty.body")}
            </p>
          </div>
        ) : null}
      </section>

      <p className="px-2 pb-2 text-[13px] leading-5 text-muted-foreground">
        {t("footer")}
      </p>
    </div>
  );
}
