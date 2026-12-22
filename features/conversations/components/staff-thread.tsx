"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { useThreadPagination } from "./use-thread-pagination";
import type { ThreadMessage } from "@/features/conversations/queries";
import type { TicketHistoryEvent } from "@/features/audit/domain";
import { TicketEventLine } from "@/features/audit/components/ticket-event-line";
import {
  THREAD_ENTRY_FOCUS_SELECTOR,
  visibleThreadEntries,
} from "@/features/audit/components/thread-timeline";
import { MessageEntry } from "./message-entry";

// Staff thread stream: newest page server-rendered, older pages fetched with
// the same opaque keyset cursor. Internal notes stay in the stream under RLS.
// Ticket event lines merge with the messages at render time; while older
// pages remain, events older than the oldest loaded message stay hidden.
export function StaffThread({
  orgSlug,
  ticketId,
  messages: initialMessages,
  events,
  hasMore: initialHasMore,
  nextCursor: initialNextCursor,
}: {
  orgSlug: string;
  ticketId: string;
  messages: readonly ThreadMessage[];
  events: readonly TicketHistoryEvent[];
  hasMore: boolean;
  nextCursor: string | null;
}) {
  const {
    messages,
    hasMore,
    pending,
    error,
    announcement,
    listRef,
    captureScroll,
    loadEarlier,
  } = useThreadPagination<ThreadMessage>({
    orgSlug,
    ticketId,
    initialMessages,
    initialHasMore,
    initialNextCursor,
  });
  const controlWasShown = useRef(hasMore);
  const entries = visibleThreadEntries(messages, events, hasMore);
  const t = useTranslations("Conversations.staff.thread");

  useEffect(() => {
    if (controlWasShown.current && !hasMore) {
      listRef.current
        ?.querySelector<HTMLElement>(THREAD_ENTRY_FOCUS_SELECTOR)
        ?.focus();
    }
    controlWasShown.current = hasMore;
  }, [hasMore, listRef]);

  return (
    <>
      {error ? (
        <div className="shrink-0 px-4 pt-3 md:px-6">
          <InlineNotice tone="error" title={error} />
        </div>
      ) : null}
      {hasMore ? (
        <div className="shrink-0 px-4 pt-3 md:px-6">
          <button
            type="button"
            data-load-earlier-messages
            aria-controls="staff-thread-list"
            aria-busy={pending}
            aria-disabled={pending}
            onClick={() => {
              if (pending) {
                return;
              }
              captureScroll();
              loadEarlier();
            }}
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
        id="staff-thread-list"
        data-staff-thread
        className="m-0 flex min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-3 md:gap-6 md:px-6 md:py-4"
      >
        {entries.map((entry) =>
          entry.kind === "message" ? (
            <MessageEntry key={`message-${entry.id}`} message={entry.message} />
          ) : (
            <TicketEventLine
              key={`event-${entry.id}`}
              event={entry.event}
              viewer="staff"
            />
          ),
        )}
      </ul>
    </>
  );
}
