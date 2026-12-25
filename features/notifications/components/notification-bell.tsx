"use client";

import { useCallback, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { trapTabKey } from "@/components/ui/focus-trap";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useCompactViewport } from "@/components/shared/use-compact-viewport";
import { NotificationPanel } from "./notification-panel";
import { useNotifications } from "./use-notifications";

export type NotificationCountTone = "default" | "neutral";

type NotificationBellProps = {
  userId: string;
  initialUnreadCount: number;
  // Present only inside /o/[orgSlug]: mark-all clears that organisation.
  organizationId?: string;
  className?: string;
  // Product screens keep the primary focus chip; Showcase passes "neutral".
  countTone?: NotificationCountTone;
};

// Presentation follows the viewport: a 380px popover at tablet and desktop
// widths and a full-height sheet below 768px. The same panel content renders
// in both shells. The trigger is owned here; the shell never sees the hook.
export function NotificationBell({
  userId,
  initialUnreadCount,
  organizationId,
  className,
  countTone = "default",
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const compact = useCompactViewport(close);
  const panelRef = useRef<HTMLDivElement>(null);

  const {
    notifications,
    unreadCount,
    organizationUnreadCount,
    status,
    announcement,
    markingAll,
    markOne,
    markAll,
    retry,
  } = useNotifications({ userId, initialUnreadCount, organizationId });

  const changeOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      // Opening reconciles anything missed while the channel was down.
      if (next) {
        retry();
      }
    },
    [retry],
  );

  const t = useTranslations("Notifications");

  // The count is part of the name, not colour or the badge alone.
  const label = t("bell.unread", { count: unreadCount });

  const trigger = (
    <button
      type="button"
      aria-label={label}
      className={cn(
        "relative inline-flex size-9 items-center justify-center rounded-full text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:size-11",
        className,
      )}
    >
      <Bell aria-hidden="true" className="size-5" />
      {unreadCount > 0 ? (
        <span
          aria-hidden="true"
          className={
            countTone === "neutral"
              ? "absolute -top-0.5 -end-0.5 inline-flex min-w-4 items-center justify-center rounded-full border border-border bg-surface-container px-1 text-[11px] leading-4 font-semibold text-on-surface"
              : "absolute -top-0.5 -end-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-focus px-1 text-[11px] leading-4 font-semibold text-background"
          }
        >
          {unreadCount}
        </span>
      ) : null}
    </button>
  );

  const panel = (title: React.ReactNode, headerAside?: React.ReactNode) => (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      <NotificationPanel
        title={title}
        headerAside={headerAside}
        notifications={notifications}
        unreadCount={unreadCount}
        status={status}
        canMarkAll={Boolean(organizationId) && organizationUnreadCount > 0}
        markingAll={markingAll}
        onMarkAll={() => {
          // The mark-all control unmounts once every dot is gone; keep
          // keyboard focus inside the panel instead of dropping it to body.
          void markAll().then(() => panelRef.current?.focus());
        }}
        onRetry={retry}
        onSelect={(id) => {
          close();
          void markOne(id);
        }}
      />
    </div>
  );

  return (
    <>
      <p
        role="status"
        aria-live="polite"
        data-notification-live
        className="sr-only"
      >
        {announcement}
      </p>
      {compact ? (
        <Sheet open={open} onOpenChange={changeOpen}>
          <SheetTrigger render={trigger} />
          <SheetContent
            side="inline-end"
            showCloseButton={false}
            initialFocus={panelRef}
            onKeyDown={trapTabKey}
            className="gap-0 rounded-none border-y-0 border-e-0 p-4 data-[side=inline-end]:w-full data-[side=inline-end]:sm:max-w-none"
          >
            {panel(
              <SheetTitle className="text-base leading-6 font-semibold">
                {t("panel.title")}
              </SheetTitle>,
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("panel.close")}
                  />
                }
              >
                <X aria-hidden="true" />
              </SheetClose>,
            )}
          </SheetContent>
        </Sheet>
      ) : (
        <Popover open={open} onOpenChange={changeOpen}>
          <PopoverTrigger render={trigger} />
          <PopoverContent
            align="end"
            sideOffset={8}
            initialFocus={panelRef}
            onKeyDown={trapTabKey}
            className="max-h-[calc(100vh-80px)] w-[380px] gap-0 p-1"
          >
            {panel(
              <PopoverTitle className="text-base leading-6 font-semibold">
                {t("panel.title")}
              </PopoverTitle>,
            )}
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
