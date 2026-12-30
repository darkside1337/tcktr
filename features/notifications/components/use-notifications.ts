"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useLocale, useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  getDemoBrowserSupabaseClient,
  getRealBrowserSupabaseClient,
} from "@/lib/auth/browser";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  demoMarkAllNotificationsReadAction,
  demoMarkNotificationReadAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/features/notifications/actions";
import {
  fetchNotifications,
  fetchUnreadCounts,
} from "@/features/notifications/client-reads";
import { notificationTitleText } from "@/features/notifications/domain";
import type { NotificationDto } from "@/features/notifications/queries";
import {
  NOTIFICATIONS_REALTIME_TABLE,
  notificationsRealtimeFilter,
  notificationsRealtimeInstanceId,
  notificationsRealtimeTopic,
} from "@/features/notifications/realtime";
import { NOTIFICATIONS_PAGE_SIZE } from "@/features/notifications/schemas";
import { createAnnouncementScheduler } from "./announcement-scheduler";
import { unreadCountsFromPage } from "./notification-refresh-state";
import {
  countAfterMarkAll,
  decideNotificationRefresh,
  isCurrentNotificationRequest,
  organizationCountAfterMarkOne,
} from "./notification-refresh-state";
import { createRefreshScheduler } from "./refresh-scheduler";

export type NotificationsStatus = "loading" | "ready" | "error";

type UseNotificationsOptions = {
  userId: string;
  initialUnreadCount: number;
  // Present only inside /o/[orgSlug]; mark-all is organisation-scoped.
  organizationId?: string;
  pageSize?: number;
};

type RefreshOptions = { announce?: boolean };

export type UseNotificationsResult = {
  notifications: NotificationDto[];
  unreadCount: number;
  organizationUnreadCount: number;
  status: NotificationsStatus;
  announcement: string;
  markingAll: boolean;
  markOne: (id: string) => Promise<void>;
  markAll: () => Promise<void>;
  retry: () => void;
};

// Each mode owns its stable browser client (real and demo cookies are
// independent); the hook chooses by workspace mode, never by request data.
function notificationClient(mode: "real" | "demo"): SupabaseClient {
  return mode === "demo"
    ? getDemoBrowserSupabaseClient()
    : getRealBrowserSupabaseClient();
}

let lastOptimisticReadAt = 0;

function nextOptimisticReadAt(): string {
  lastOptimisticReadAt = Math.max(Date.now(), lastOptimisticReadAt + 1);
  return new Date(lastOptimisticReadAt).toISOString();
}

// Owns the bell's client state: the RLS re-query, the identifier-only Realtime
// subscription and the mark actions. The event payload is never read past its
// arrival: every event only triggers a re-query, and nothing renders from it.
export function useNotifications({
  userId,
  initialUnreadCount,
  organizationId,
  pageSize = NOTIFICATIONS_PAGE_SIZE,
}: UseNotificationsOptions): UseNotificationsResult {
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const t = useTranslations("Notifications");
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  // The current organisation's share of the count. Mark-all only clears that
  // organisation, so it may not be offered from the user-global total.
  const [organizationUnreadCount, setOrganizationUnreadCount] = useState(0);
  const [status, setStatus] = useState<NotificationsStatus>("loading");
  const [announcement, setAnnouncement] = useState("");
  // Clears the live region before every write so an identical repeat still
  // reaches assistive technology as a change. Each write commits synchronously:
  // React can otherwise coalesce the clear and rewrite into one render that
  // leaves the DOM text unchanged and the region silent.
  const announcements = useMemo(
    () =>
      createAnnouncementScheduler((text) => {
        flushSync(() => setAnnouncement(text));
      }),
    [],
  );
  const [markingAll, setMarkingAll] = useState(false);
  const mode = useWorkspaceMode();

  useEffect(() => () => announcements.cancel(), [announcements]);

  const notificationsRef = useRef<NotificationDto[]>([]);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  // The newest response wins: a slow earlier query can never overwrite a
  // later one, and duplicate or out-of-order events are idempotent because
  // each of them is just one more full re-query.
  const latestRequest = useRef(0);
  // Incremented whenever a successful re-query applies authoritative state so
  // a failed optimistic action does not roll back over that newer state.
  const appliedRefresh = useRef(0);
  // The read in flight, so a newer trigger (or a mark-read) can abort it
  // instead of letting two requests and their server queries overlap.
  const inFlight = useRef<AbortController | null>(null);
  // null until the first successful query. The baseline itself is never
  // announced; only rows that appear after it are.
  const knownIds = useRef<Set<string> | null>(null);
  const previousUnread = useRef(initialUnreadCount);

  const refresh = useCallback(
    async ({ announce = true }: RefreshOptions = {}) => {
      const request = ++latestRequest.current;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      try {
        // A short page contains every visible row, so its counts are exact.
        // A full page is capped: the user-global unread total then comes from
        // its own RLS-scoped query, which also proves the current
        // organisation's share for mark-all.
        const rows = await fetchNotifications(
          { limit: pageSize },
          controller.signal,
          mode,
        );
        const counts =
          rows.length < pageSize
            ? unreadCountsFromPage(rows, organizationId)
            : await fetchUnreadCounts(organizationId, controller.signal, mode);
        if (!isCurrentNotificationRequest(request, latestRequest.current)) {
          return;
        }
        appliedRefresh.current += 1;
        setNotifications(rows);
        setStatus("ready");
        setUnreadCount(counts.total);
        setOrganizationUnreadCount(counts.organization);

        const decision = decideNotificationRefresh(
          {
            knownIds: knownIds.current,
            previousUnread: previousUnread.current,
          },
          rows,
          counts.total,
          (notification) => notificationTitleText(t, notification, rtl),
          announce,
        );
        if (decision.announcement) {
          announcements.announce(
            t(decision.announcement.key, {
              title: decision.announcement.title,
            }),
          );
        }
        knownIds.current = decision.knownIds;
        previousUnread.current = decision.previousUnread;
      } catch {
        // An aborted read was superseded by a newer one (or unmount); the
        // newer owner is responsible for the state.
        if (controller.signal.aborted) {
          return;
        }
        if (!isCurrentNotificationRequest(request, latestRequest.current)) {
          return;
        }
        setStatus("error");
      } finally {
        if (inFlight.current === controller) {
          inFlight.current = null;
        }
      }
    },
    [announcements, mode, organizationId, pageSize, rtl, t],
  );

  // Leaving the screen stops the read it started.
  useEffect(() => () => inFlight.current?.abort(), []);

  const markOne = useCallback(
    async (id: string) => {
      const target = notificationsRef.current.find((row) => row.id === id);
      if (!target || target.readAt !== null) {
        return;
      }

      const refreshVersion = appliedRefresh.current;
      const previousUnread = unreadCount;
      const previousOrganizationUnread = organizationUnreadCount;
      const optimisticReadAt = nextOptimisticReadAt();

      // Optimistic: a mark-read has an immediate local effect and no conflict.
      // It is also newer than any refresh already in flight, so those
      // responses are made stale here: otherwise a read that started before
      // this update can resolve afterwards and resurrect the dot and count.
      inFlight.current?.abort();
      latestRequest.current += 1;
      setNotifications((rows) =>
        rows.map((row) =>
          row.id === id ? { ...row, readAt: optimisticReadAt } : row,
        ),
      );
      setUnreadCount((count) => countAfterMarkAll(count, 1));
      setOrganizationUnreadCount((count) =>
        organizationCountAfterMarkOne(
          count,
          target.organizationId,
          organizationId,
        ),
      );

      const rollback = () => {
        if (appliedRefresh.current !== refreshVersion) {
          return;
        }
        setNotifications((rows) =>
          rows.map((row) =>
            row.id === id && row.readAt === optimisticReadAt
              ? { ...row, readAt: target.readAt }
              : row,
          ),
        );
        const removedUnread =
          previousUnread - countAfterMarkAll(previousUnread, 1);
        if (removedUnread > 0) {
          setUnreadCount((count) => count + removedUnread);
        }
        const removedOrganizationUnread =
          previousOrganizationUnread -
          organizationCountAfterMarkOne(
            previousOrganizationUnread,
            target.organizationId,
            organizationId,
          );
        if (removedOrganizationUnread > 0) {
          setOrganizationUnreadCount(
            (count) => count + removedOrganizationUnread,
          );
        }
      };

      try {
        const result =
          mode === "demo"
            ? await demoMarkNotificationReadAction(id)
            : await markNotificationReadAction(id);
        if (result.status === "unauthenticated") {
          rollback();
          announcements.announce(t("Errors.sessionExpired"));
          void refresh({ announce: false });
          return;
        }
        if (result.status === "forbidden") {
          rollback();
          void refresh({ announce: false });
          return;
        }
        // A revoked member's UPDATE is filtered by RLS: no error, zero rows.
        if (!result.changed) {
          void refresh({ announce: false });
        }
      } catch {
        rollback();
        announcements.announce(t("live.markAllFailed"));
        void refresh({ announce: false });
      }
    },
    [
      announcements,
      mode,
      organizationId,
      organizationUnreadCount,
      refresh,
      t,
      unreadCount,
    ],
  );

  const markAll = useCallback(async () => {
    if (!organizationId || markingAll) {
      return;
    }
    setMarkingAll(true);
    // A mark-all is newer than any read already in flight, so stale responses
    // cannot resolve afterwards and resurrect the read state.
    inFlight.current?.abort();
    latestRequest.current += 1;
    const refreshVersion = appliedRefresh.current;
    const previousUnread = unreadCount;
    const previousOrganizationUnread = organizationUnreadCount;
    const readAt = nextOptimisticReadAt();
    // Optimistic: mirror markOne for loaded in-scope unread rows so they render
    // read immediately and the badge/count/mark-all state stays consistent.
    const optimisticMarked = notifications.filter(
      (row) => row.organizationId === organizationId && row.readAt === null,
    ).length;
    setNotifications((rows) =>
      rows.map((row) =>
        row.organizationId === organizationId && row.readAt === null
          ? { ...row, readAt }
          : row,
      ),
    );
    if (optimisticMarked > 0) {
      setUnreadCount((count) => countAfterMarkAll(count, optimisticMarked));
      setOrganizationUnreadCount((count) =>
        countAfterMarkAll(count, optimisticMarked),
      );
    }
    const rollback = () => {
      if (appliedRefresh.current !== refreshVersion) {
        return;
      }
      setNotifications((rows) =>
        rows.map((row) =>
          row.organizationId === organizationId && row.readAt === readAt
            ? { ...row, readAt: null }
            : row,
        ),
      );
      const removedUnread =
        previousUnread - countAfterMarkAll(previousUnread, optimisticMarked);
      if (removedUnread > 0) {
        setUnreadCount((count) => count + removedUnread);
      }
      const removedOrganizationUnread =
        previousOrganizationUnread -
        countAfterMarkAll(previousOrganizationUnread, optimisticMarked);
      if (removedOrganizationUnread > 0) {
        setOrganizationUnreadCount(
          (count) => count + removedOrganizationUnread,
        );
      }
    };

    try {
      const result =
        mode === "demo"
          ? await demoMarkAllNotificationsReadAction(organizationId)
          : await markAllNotificationsReadAction(organizationId);
      if (result.status === "unauthenticated") {
        rollback();
        announcements.announce(t("Errors.sessionExpired"));
      } else if (result.status === "forbidden") {
        rollback();
        announcements.announce(t("live.markAllFailed"));
      } else {
        // Mark-all is organisation-scoped while the count is user-global:
        // adjust only the delta not already covered by the optimistic decrement
        // (handles marked >, ==, or < optimistic, never below zero), then let the
        // re-query below settle the authoritative numbers.
        const delta = result.marked - optimisticMarked;
        if (delta !== 0) {
          setUnreadCount((count) => Math.max(0, count - delta));
          setOrganizationUnreadCount((count) => Math.max(0, count - delta));
        }
      }
    } catch {
      rollback();
      announcements.announce(t("live.markAllFailed"));
    } finally {
      setMarkingAll(false);
      void refresh({ announce: false });
    }
  }, [
    announcements,
    markingAll,
    mode,
    notifications,
    organizationId,
    organizationUnreadCount,
    refresh,
    t,
    unreadCount,
  ]);

  // HeaderActions can mount more than once in a page (bar and phone drawer),
  // so each subscription gets a fresh topic suffix. The suffix must also change
  // on effect re-run/remount because the previous channel is still leaving.
  useEffect(() => {
    const client = notificationClient(mode);
    const topic = notificationsRealtimeTopic(
      userId,
      notificationsRealtimeInstanceId(),
    );
    // Private: the realtime.messages policy authorizes only this user's topic.
    const channel = client.channel(topic, { config: { private: true } });
    // Mark-all updates every unread row, and each UPDATE is its own event:
    // coalesce the burst into one re-query instead of two reads per row. The
    // mount baseline, the first join and the auth refresh share this scheduler
    // so a burst of triggers merges into one read.
    const refreshes = createRefreshScheduler((options) => refresh(options));
    // First load establishes the announcement baseline silently. A failure
    // leaves the persisted bell and its server count working; only the panel
    // shows the failure state.
    refreshes.schedule({ announce: false });

    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: NOTIFICATIONS_REALTIME_TABLE,
        filter: notificationsRealtimeFilter(userId),
      },
      () => {
        refreshes.schedule({ announce: true });
      },
    );

    let subscribed = false;
    let cancelled = false;
    void (async () => {
      // A channel's join carries the socket's access token at subscribe time.
      // The browser client starts anonymous until it reads the cookie session,
      // so subscribing immediately joins as anon and the private channel is
      // rejected. Wait for the session, hand its token to Realtime, then join.
      const { data } = await client.auth.getSession();
      if (cancelled) {
        return;
      }
      if (data.session) {
        await client.realtime.setAuth(data.session.access_token);
        if (cancelled) {
          return;
        }
      }
      channel.subscribe((state) => {
        if (state !== "SUBSCRIBED") {
          return;
        }
        // The join lands after the mount query, so anything written in that
        // gap is re-read here. The mount baseline keeps old rows silent, so
        // the first join may announce; a reconnect is silent.
        refreshes.schedule({ announce: !subscribed });
        subscribed = true;
      });
    })();

    let authPrimed = false;
    let lastAccessToken: string | null = null;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Channel auth expires with the JWT; a refreshed session re-authorizes
      // the socket without dropping the subscription. INITIAL_SESSION covers
      // the cookie session this client reads just after construction.
      if (
        (event === "INITIAL_SESSION" ||
          event === "TOKEN_REFRESHED" ||
          event === "SIGNED_IN") &&
        session
      ) {
        void client.realtime.setAuth(session.access_token);
        const changed = lastAccessToken !== session.access_token;
        const firstEvent = !authPrimed;
        lastAccessToken = session.access_token;
        authPrimed = true;
        // The first event only primes the token: the mount baseline and the
        // subscribe re-query already run on load, and the initial SIGNED_IN
        // repeats the same session. A later token change means a real auth
        // update, so re-query to pick up anything missed while it expired.
        if (!firstEvent && changed && event !== "INITIAL_SESSION") {
          refreshes.schedule({ announce: false });
        }
      }
    });

    return () => {
      cancelled = true;
      refreshes.cancel();
      data.subscription.unsubscribe();
      void client.removeChannel(channel);
    };
  }, [mode, refresh, userId]);

  const retry = useCallback(() => {
    void refresh();
  }, [refresh]);

  return {
    notifications,
    unreadCount,
    organizationUnreadCount,
    status,
    announcement,
    markingAll,
    markOne,
    markAll,
    retry,
  };
}
