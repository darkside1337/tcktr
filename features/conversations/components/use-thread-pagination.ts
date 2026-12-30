"use client";

import {
  startTransition as startNonUrgentTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  demoLoadEarlierRepliesAction,
  loadEarlierRepliesAction,
} from "@/features/conversations/thread-actions";

export type ThreadMessageLike = { id: string };

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export type ThreadScrollAnchor = {
  scrollTop: number;
  scrollHeight: number;
};

export function scrollTopAfterPrepend(
  anchor: ThreadScrollAnchor | null,
  scrollHeight: number,
): number | null {
  if (!anchor) {
    return null;
  }
  const delta = scrollHeight - anchor.scrollHeight;
  return delta > 0 ? anchor.scrollTop + delta : null;
}

export function prependOlderMessages<T extends ThreadMessageLike>(
  current: T[],
  older: readonly T[],
): T[] {
  const known = new Set(current.map((message) => message.id));
  const fresh = older.filter((message) => !known.has(message.id));
  return fresh.length > 0 ? [...fresh, ...current] : current;
}

export type InitialReconciliation<T extends ThreadMessageLike> =
  | {
      mode: "replace";
      messages: T[];
      hasMore: boolean;
      nextCursor: string | null;
    }
  | { mode: "merge"; messages: T[] };

// A refreshed server page either overlaps the loaded stream (a reply shifted
// the newest window) or is disconnected (more than a page of new messages
// arrived). Overlapping refreshes always append only unseen rows and keep the
// current page boundary and cursor intact, even before older pages have been
// requested. A disconnected refresh must reset to the fresh page and cursor
// rather than append across an unknown gap.
export function reconcileInitialMessages<T extends ThreadMessageLike>({
  current,
  incoming,
  initialHasMore,
  initialNextCursor,
}: {
  current: T[];
  incoming: readonly T[];
  initialHasMore: boolean;
  initialNextCursor: string | null;
}): InitialReconciliation<T> {
  const known = new Set(current.map((message) => message.id));
  const overlaps = incoming.some((message) => known.has(message.id));
  if (overlaps) {
    const added = incoming.filter((message) => !known.has(message.id));
    return {
      mode: "merge",
      messages: added.length > 0 ? [...current, ...added] : current,
    };
  }
  return {
    mode: "replace",
    messages: [...incoming],
    hasMore: initialHasMore,
    nextCursor: initialNextCursor,
  };
}

type ThreadPaginationInput<T extends ThreadMessageLike> = {
  orgSlug: string;
  ticketId: string;
  initialMessages: readonly T[];
  initialHasMore: boolean;
  initialNextCursor: string | null;
};

export type ThreadPagination<T extends ThreadMessageLike> = {
  messages: T[];
  hasMore: boolean;
  pending: boolean;
  error: string | null;
  announcement: string;
  listRef: React.RefObject<HTMLUListElement | null>;
  captureScroll: () => void;
  loadEarlier: () => void;
};

// Owns accumulated thread pages and the load-earlier action. The server's
// initial page stays authoritative for the newest window; older pages are
// prepended by id so a refresh after replying never duplicates a row.
export function useThreadPagination<T extends ThreadMessageLike>({
  orgSlug,
  ticketId,
  initialMessages,
  initialHasMore,
  initialNextCursor,
}: ThreadPaginationInput<T>): ThreadPagination<T> {
  const t = useTranslations("Conversations.thread");
  const mode = useWorkspaceMode();
  const [messages, setMessages] = useState<T[]>(() => [...initialMessages]);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pending, startTransition] = useTransition();
  const loadInFlight = useRef(false);
  const generation = useRef(0);
  const requestToken = useRef(0);
  const previousInitialIds = useRef(
    initialMessages.map((message) => message.id).join(","),
  );
  const listRef = useRef<HTMLUListElement>(null);
  const scrollAnchor = useRef<ThreadScrollAnchor | null>(null);
  const prependPending = useRef(false);

  useEffect(() => {
    const ids = initialMessages.map((message) => message.id).join(",");
    if (ids === previousInitialIds.current) {
      return;
    }
    previousInitialIds.current = ids;
    const next = reconcileInitialMessages({
      current: messages,
      incoming: initialMessages,
      initialHasMore,
      initialNextCursor,
    });
    if (next.mode === "replace") {
      generation.current += 1;
      requestToken.current += 1;
      loadInFlight.current = false;
      scrollAnchor.current = null;
      prependPending.current = false;
      startNonUrgentTransition(() => {
        setMessages(next.messages);
        setHasMore(next.hasMore);
        setNextCursor(next.nextCursor);
      });
      return;
    }
    startNonUrgentTransition(() => {
      setMessages(next.messages);
    });
  }, [initialMessages, initialHasMore, initialNextCursor, messages]);

  const captureScroll = useCallback(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    scrollAnchor.current = {
      scrollTop: list.scrollTop,
      scrollHeight: list.scrollHeight,
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    const list = listRef.current;
    if (!prependPending.current) {
      // A refresh may append new rows below the viewport while an older page
      // is still loading. Track that height so the later prepend adjusts only
      // for the rows inserted above.
      if (scrollAnchor.current && list) {
        scrollAnchor.current = {
          scrollTop: scrollAnchor.current.scrollTop,
          scrollHeight: list.scrollHeight,
        };
      }
      return;
    }
    prependPending.current = false;
    const anchor = scrollAnchor.current;
    scrollAnchor.current = null;
    if (!list || !anchor) {
      return;
    }
    const nextTop = scrollTopAfterPrepend(anchor, list.scrollHeight);
    if (nextTop !== null) {
      list.scrollTop = nextTop;
    }
  }, [messages]);

  // A load that ends without changing `messages` never runs the layout effect
  // above, so clear any captured anchor once the transition settles.
  useEffect(() => {
    if (!pending) {
      scrollAnchor.current = null;
      prependPending.current = false;
    }
  }, [pending]);

  useEffect(
    () => () => {
      scrollAnchor.current = null;
      prependPending.current = false;
    },
    [],
  );

  const loadEarlier = useCallback(() => {
    if (!hasMore || nextCursor === null) {
      scrollAnchor.current = null;
      prependPending.current = false;
      return;
    }
    if (loadInFlight.current || pending) {
      return;
    }
    const cursor = nextCursor;
    const requestGeneration = generation.current;
    const token = requestToken.current + 1;
    requestToken.current = token;
    loadInFlight.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await (
          mode === "demo"
            ? demoLoadEarlierRepliesAction
            : loadEarlierRepliesAction
        )({
          orgSlug,
          ticketId,
          cursor,
        });
        if (requestGeneration !== generation.current) {
          return;
        }
        if (result.status === "error") {
          scrollAnchor.current = null;
          prependPending.current = false;
          setError(result.notice);
          setAnnouncement(result.notice);
          return;
        }
        const olderMessages = result.messages as unknown as T[];
        setMessages((current) => {
          const next = prependOlderMessages(current, olderMessages);
          if (next === current) {
            scrollAnchor.current = null;
            prependPending.current = false;
            return current;
          }
          prependPending.current = true;
          return next;
        });
        setHasMore(result.hasMore);
        setNextCursor(result.nextCursor);
        setAnnouncement(
          result.messages.length > 0 ? t("loadedEarlier") : t("noEarlier"),
        );
      } catch {
        if (requestGeneration !== generation.current) {
          return;
        }
        scrollAnchor.current = null;
        prependPending.current = false;
        setError(t("loadFailure"));
        setAnnouncement(t("loadFailure"));
      } finally {
        if (requestToken.current === token) {
          loadInFlight.current = false;
        }
      }
    });
  }, [hasMore, mode, nextCursor, orgSlug, pending, t, ticketId]);

  return {
    messages,
    hasMore,
    pending,
    error,
    announcement,
    listRef,
    captureScroll,
    loadEarlier,
  };
}
