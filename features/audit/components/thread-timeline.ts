import {
  mergeThreadTimeline,
  type ThreadTimelineEntry,
  type TicketHistoryEvent,
} from "@/features/audit/domain";

// The oldest merged entry the load-earlier control focuses when it unmounts.
export const THREAD_ENTRY_FOCUS_SELECTOR =
  "[data-message-entry], [data-history-event]";

// While older message pages remain, the stream keeps only the contiguous
// newest suffix from the oldest loaded message: an event older than that
// message stays hidden until the page that contains the message loads.
export function visibleThreadEntries<
  TMessage extends { id: string; createdAt: string },
>(
  messages: readonly TMessage[],
  events: readonly TicketHistoryEvent[],
  hasMore: boolean,
): ThreadTimelineEntry<TMessage>[] {
  const merged = mergeThreadTimeline(messages, events);
  if (!hasMore) {
    return merged;
  }
  const firstMessage = merged.findIndex((entry) => entry.kind === "message");
  return firstMessage === -1 ? merged : merged.slice(firstMessage);
}
