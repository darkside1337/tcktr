"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { MessageEntry } from "@/features/conversations/components/message-entry";
import { useThreadPagination } from "@/features/conversations/components/use-thread-pagination";
import type { PublicMessage } from "@/features/conversations/queries";
import type { TicketHistoryEvent } from "@/features/audit/domain";
import { TicketEventLine } from "@/features/audit/components/ticket-event-line";
import {
  THREAD_ENTRY_FOCUS_SELECTOR,
  visibleThreadEntries,
} from "@/features/audit/components/thread-timeline";

// P-11's phone window shows the latest five merged entries (messages and
// event lines) until the reader reveals them. With more than one page, the
// same control loads older pages from the server and reveals them; the window
// stays CSS-driven so the server render and first client render agree exactly.
// Focus moves to the oldest entry when the control disappears, and the list
// scroll position is anchored when older entries are prepended.
const LATEST_ON_PHONE = 5;

export function CustomerThread({
  orgSlug,
  ticketId,
  messages: initialMessages,
  events,
  hasMore: initialHasMore,
  nextCursor: initialNextCursor,
}: {
  orgSlug: string;
  ticketId: string;
  messages: readonly PublicMessage[];
  events: readonly TicketHistoryEvent[];
  hasMore: boolean;
  nextCursor: string | null;
}) {
  const t = useTranslations("Conversations.thread");
  const [revealed, setRevealed] = useState(false);
  const scrolledToLatest = useRef(false);

  const {
    messages,
    hasMore,
    pending,
    error,
    announcement,
    listRef,
    captureScroll,
    loadEarlier,
  } = useThreadPagination<PublicMessage>({
    orgSlug,
    ticketId,
    initialMessages,
    initialHasMore,
    initialNextCursor,
  });

  const entries = visibleThreadEntries(messages, events, hasMore);
  const revealOnly = !hasMore;
  const canReveal = entries.length > LATEST_ON_PHONE && !revealed;
  const showLoadEarlier = hasMore || canReveal;
  const controlWasShown = useRef(showLoadEarlier);

  // On a phone, open at the latest entry of the truncated window. This is
  // a post-mount scroll only, so the server markup is never contradicted.
  useEffect(() => {
    if (scrolledToLatest.current) {
      return;
    }
    scrolledToLatest.current = true;
    const list = listRef.current;
    if (!list || revealed || entries.length <= LATEST_ON_PHONE) {
      return;
    }
    if (window.matchMedia("(max-width: 767px)").matches) {
      list.scrollTop = list.scrollHeight;
    }
  }, [listRef, entries.length, revealed]);

  useEffect(() => {
    if (controlWasShown.current && !showLoadEarlier) {
      listRef.current
        ?.querySelector<HTMLElement>(THREAD_ENTRY_FOCUS_SELECTOR)
        ?.focus();
    }
    controlWasShown.current = showLoadEarlier;
  }, [listRef, showLoadEarlier]);

  const handleLoadEarlier = () => {
    if (pending) {
      return;
    }
    if (!hasMore) {
      setRevealed(true);
      return;
    }
    if (!revealed) {
      setRevealed(true);
    }
    captureScroll();
    loadEarlier();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {error ? (
        <div className="shrink-0 pb-2">
          <InlineNotice tone="error" title={error} />
        </div>
      ) : null}
      {showLoadEarlier ? (
        <div className={`shrink-0 ${revealOnly ? "md:hidden" : ""}`}>
          <button
            type="button"
            data-load-earlier-replies
            aria-controls="customer-thread-list"
            aria-expanded={revealed}
            aria-busy={pending}
            aria-disabled={pending}
            onClick={handleLoadEarlier}
            className="inline-flex h-11 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:opacity-60"
          >
            {t("loadEarlier")}
          </button>
        </div>
      ) : null}
      <p
        role="status"
        aria-live="polite"
        data-thread-status
        className="sr-only"
      >
        {announcement}
      </p>
      <ul
        ref={listRef}
        id="customer-thread-list"
        data-customer-thread
        data-revealed={revealed ? "true" : "false"}
        className="m-0 flex min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto overscroll-contain pt-0 pb-4 md:gap-6 [&[data-revealed=false]>li:nth-last-child(n+6)]:max-md:hidden"
      >
        {entries.map((entry) =>
          entry.kind === "message" ? (
            <MessageEntry key={`message-${entry.id}`} message={entry.message} />
          ) : (
            <TicketEventLine
              key={`event-${entry.id}`}
              event={entry.event}
              viewer="customer"
            />
          ),
        )}
      </ul>
    </div>
  );
}
