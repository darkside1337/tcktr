"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { loadEarlierRepliesAction } from "../thread-actions";

type ThreadMessageLike = { id: string };

const LOAD_FAILURE_NOTICE = "Earlier replies could not be loaded. Try again.";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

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
  const [messages, setMessages] = useState<T[]>(() => [...initialMessages]);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [pending, startTransition] = useTransition();
  const loadedOlder = useRef(false);
  const previousInitialIds = useRef(
    initialMessages.map((message) => message.id).join(","),
  );
  const listRef = useRef<HTMLUListElement>(null);
  const scrollAnchor = useRef<{
    scrollTop: number;
    scrollHeight: number;
  } | null>(null);

  useEffect(() => {
    const ids = initialMessages.map((message) => message.id).join(",");
    if (ids === previousInitialIds.current) {
      return;
    }
    previousInitialIds.current = ids;
    if (!loadedOlder.current) {
      setMessages([...initialMessages]);
      setHasMore(initialHasMore);
      setNextCursor(initialNextCursor);
      return;
    }
    setMessages((current) => {
      const known = new Set(current.map((message) => message.id));
      const added = initialMessages.filter(
        (message) => !known.has(message.id),
      ) as T[];
      return added.length > 0 ? [...current, ...added] : current;
    });
  }, [initialMessages, initialHasMore, initialNextCursor]);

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
    const anchor = scrollAnchor.current;
    if (!list || !anchor) {
      return;
    }
    scrollAnchor.current = null;
    const delta = list.scrollHeight - anchor.scrollHeight;
    if (delta > 0) {
      list.scrollTop = anchor.scrollTop + delta;
    }
  }, [messages]);

  const loadEarlier = useCallback(() => {
    if (pending || !hasMore || nextCursor === null) {
      return;
    }
    const cursor = nextCursor;
    setError(null);
    startTransition(async () => {
      try {
        const result = await loadEarlierRepliesAction({
          orgSlug,
          ticketId,
          cursor,
        });
        if (result.status === "error") {
          setError(result.notice);
          setAnnouncement(result.notice);
          return;
        }
        loadedOlder.current = true;
        setMessages((current) => {
          const known = new Set(current.map((message) => message.id));
          const older = (result.messages as unknown as T[]).filter(
            (message) => !known.has(message.id),
          );
          return older.length > 0 ? [...older, ...current] : current;
        });
        setHasMore(result.hasMore);
        setNextCursor(result.nextCursor);
        setAnnouncement(
          result.messages.length > 0
            ? "Earlier replies loaded"
            : "No earlier replies",
        );
      } catch {
        setError(LOAD_FAILURE_NOTICE);
        setAnnouncement(LOAD_FAILURE_NOTICE);
      }
    });
  }, [hasMore, nextCursor, orgSlug, pending, ticketId]);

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
