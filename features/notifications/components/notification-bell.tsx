"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import { cn } from "cn";
import { Button } from "../../../components/ui/button";
import { trapTabKey } from "../../../components/ui/focus-trap";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "../../../components/ui/popover";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "../../../components/ui/sheet";
import { NotificationPanel } from "./notification-panel";
import { useNotifications } from "./use-notifications";

type NotificationBellProps = {
  userId: string;
  initialUnreadCount: number;
  // Present only inside /o/[orgSlug]: mark-all clears that organisation.
  organizationId?: string;
  className?: string;
};

// Presentation follows the viewport: a 380px popover at tablet and desktop
// widths and a full-height sheet below 768px. The same panel content renders
// in both shells. The trigger is owned here; the shell never sees the hook.
function useCompactSheet(closeSheet: () => void) {
  const [compact, setCompact] = useState(false);
  const settled = useRef(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => {
      setCompact(query.matches);
      // The first update only reveals the real viewport after hydration, so a
      // panel opened in that window keeps its open state. Later crossings
      // close it, so an open popover cannot reappear as a sheet.
      if (settled.current) {
        closeSheet();
      }
      settled.current = true;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [closeSheet]);

  return compact;
}

export function NotificationBell({
  userId,
  initialUnreadCount,
  organizationId,
  className,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const compact = useCompactSheet(close);
  const panelRef = useRef<HTMLDivElement>(null);

  const {
    notifications,
    unreadCount,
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

  // The count is part of the name, not colour or the badge alone.
  const label =
    unreadCount > 0
      ? `Notifications, ${unreadCount} unread`
      : "Notifications, no unread alerts";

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
          className="absolute -top-0.5 -right-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-focus px-1 text-[11px] leading-4 font-semibold text-background"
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
        canMarkAll={Boolean(organizationId)}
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
            side="right"
            showCloseButton={false}
            initialFocus={panelRef}
            onKeyDown={trapTabKey}
            className="gap-0 rounded-none border-y-0 border-r-0 p-4 data-[side=right]:w-full data-[side=right]:sm:max-w-none"
          >
            {panel(
              <SheetTitle className="text-base leading-6 font-semibold">
                Notifications
              </SheetTitle>,
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Close notifications"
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
                Notifications
              </PopoverTitle>,
            )}
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
