"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "../../../lib/auth/browser";
import {
  listNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "../actions";
import type { NotificationDto } from "../queries";
import {
  NOTIFICATIONS_REALTIME_TABLE,
  notificationsRealtimeFilter,
  notificationsRealtimeTopic,
} from "../realtime";

export const NOTIFICATIONS_PAGE_SIZE = 30;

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
  status: NotificationsStatus;
  announcement: string;
  markingAll: boolean;
  markOne: (id: string) => Promise<void>;
  markAll: () => Promise<void>;
  retry: () => void;
};

function announcementFor(title: string): string {
  return `New alert: ${/[.!?]$/.test(title) ? title : `${title}.`}`;
}

// One browser client per tab: @supabase/ssr expects a singleton, and each
// extra instance would open its own Realtime socket and auth refresh timer.
let browserClient: SupabaseClient | undefined;

function notificationClient(): SupabaseClient {
  browserClient ??= createBrowserSupabaseClient();
  return browserClient;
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
  const [status, setStatus] = useState<NotificationsStatus>("loading");
  const [announcement, setAnnouncement] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const notificationsRef = useRef<NotificationDto[]>([]);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  // The newest response wins: a slow earlier query can never overwrite a
  // later one, and duplicate or out-of-order events are idempotent because
  // each of them is just one more full re-query.
  const latestRequest = useRef(0);
  // null until the first successful query. The baseline itself is never
  // announced; only rows that appear after it are.
  const knownIds = useRef<Set<string> | null>(null);
  const previousUnread = useRef(initialUnreadCount);

  const refresh = useCallback(
    async ({ announce = true }: RefreshOptions = {}) => {
      const request = ++latestRequest.current;
      try {
        const rows = await listNotificationsAction({ limit: pageSize });
        if (request !== latestRequest.current) {
          return;
        }
        setNotifications(rows);
        setStatus("ready");
        // A short page is the whole list, so its unread count is exact. A full
        // page cannot prove the user-global total; the server count stays.
        const exactUnread =
          rows.length < pageSize
            ? rows.filter((row) => row.readAt === null).length
            : null;
        if (exactUnread !== null) {
          setUnreadCount(exactUnread);
        }

        const known = knownIds.current;
        if (known === null) {
          // No baseline yet: only a count that grew can prove an arrival.
          const grew =
            exactUnread !== null && exactUnread > previousUnread.current;
          const newestUnread = rows.find((row) => row.readAt === null);
          if (announce && grew && newestUnread) {
            setAnnouncement(announcementFor(newestUnread.title));
          }
        } else {
          const fresh = rows.filter((row) => !known.has(row.id));
          if (announce && fresh.length > 0) {
            setAnnouncement(announcementFor(fresh[0].title));
          }
        }
        knownIds.current = new Set([
          ...(known ?? []),
          ...rows.map((row) => row.id),
        ]);
        previousUnread.current = exactUnread ?? previousUnread.current;
      } catch {
        if (request !== latestRequest.current) {
          return;
        }
        setStatus("error");
      }
    },
    [pageSize],
  );

  // First load establishes the announcement baseline. A failure leaves the
  // persisted bell and its server count working; only the panel shows the
  // failure state.
  useEffect(() => {
    void (async () => {
      await refresh({ announce: false });
    })();
  }, [refresh]);

  const markOne = useCallback(
    async (id: string) => {
      const target = notificationsRef.current.find((row) => row.id === id);
      if (!target || target.readAt !== null) {
        return;
      }

      // Optimistic: a mark-read has an immediate local effect and no conflict.
      setNotifications((rows) =>
        rows.map((row) =>
          row.id === id ? { ...row, readAt: new Date().toISOString() } : row,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));

      try {
        const changed = await markNotificationReadAction(id);
        // A revoked member's UPDATE is filtered by RLS: no error, zero rows.
        if (!changed) {
          void refresh({ announce: false });
        }
      } catch {
        void refresh({ announce: false });
      }
    },
    [refresh],
  );

  const markAll = useCallback(async () => {
    if (!organizationId || markingAll) {
      return;
    }
    setMarkingAll(true);
    try {
      await markAllNotificationsReadAction(organizationId);
    } catch {
      setAnnouncement("Could not mark alerts as read.");
    } finally {
      setMarkingAll(false);
      // The unread count is user-global while mark-all is organisation-scoped,
      // so reconcile with a re-query instead of zeroing the count.
      void refresh({ announce: false });
    }
  }, [markingAll, organizationId, refresh]);

  // One channel per mounted bell. HeaderActions can mount more than once in a
  // page (bar and phone drawer), so the topic carries a unique instance id
  // instead of the shared constant alone.
  const instanceId = useId();
  useEffect(() => {
    const client = notificationClient();
    const topic = notificationsRealtimeTopic(userId, instanceId);
    // Private: the realtime.messages policy authorizes only this user's topic.
    const channel = client.channel(topic, { config: { private: true } });

    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: NOTIFICATIONS_REALTIME_TABLE,
        filter: notificationsRealtimeFilter(userId),
      },
      () => {
        void refresh();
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
        void refresh({ announce: !subscribed });
        subscribed = true;
      });
    })();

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
        client.realtime.setAuth(session.access_token);
      }
    });

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
      void client.removeChannel(channel);
    };
  }, [instanceId, refresh, userId]);

  const retry = useCallback(() => {
    void refresh();
  }, [refresh]);

  return {
    notifications,
    unreadCount,
    status,
    announcement,
    markingAll,
    markOne,
    markAll,
    retry,
  };
}
