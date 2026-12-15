"use client";

import { useEffect, useRef, useState } from "react";
import { MessageEntry } from "../../conversations/components/message-entry";
import type { PublicMessage } from "../../conversations/queries";

// P-11's frame tops a phone thread with a quiet "Load earlier replies"
// control over the latest entries only. The window is CSS-driven so the
// server render and the first client render agree exactly (no hydration
// mismatch and no width guess during render): every message stays in the
// DOM in server order, and below md the entries older than the latest
// five are hidden until the control reveals them all in one step. At md
// and up the media condition never applies, so desktop and tablet always
// show the full thread. Revealing moves focus to the oldest revealed
// entry so keyboard focus is never lost when the button unmounts, and on
// a phone the scroller starts at the latest entry rather than the oldest.
const LATEST_ON_PHONE = 5;

export function CustomerThread({
  messages,
}: {
  messages: readonly PublicMessage[];
}) {
  const [revealed, setRevealed] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const revealFocused = useRef(false);
  const scrolledToLatest = useRef(false);

  const showLoadEarlier = messages.length > LATEST_ON_PHONE && !revealed;

  // On a phone, open at the latest entry of the truncated window. This is
  // a post-mount scroll only, so the server markup is never contradicted.
  useEffect(() => {
    if (scrolledToLatest.current) {
      return;
    }
    scrolledToLatest.current = true;
    const list = listRef.current;
    if (!list || revealed || messages.length <= LATEST_ON_PHONE) {
      return;
    }
    if (window.matchMedia("(max-width: 767px)").matches) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages.length, revealed]);

  useEffect(() => {
    if (!revealed || revealFocused.current) {
      return;
    }
    revealFocused.current = true;
    listRef.current
      ?.querySelector<HTMLElement>("[data-message-entry]")
      ?.focus();
  }, [revealed]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showLoadEarlier ? (
        <div className="shrink-0 md:hidden">
          <button
            type="button"
            data-load-earlier-replies
            aria-expanded={revealed}
            onClick={() => setRevealed(true)}
            className="inline-flex h-11 items-center rounded-md text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Load earlier replies
          </button>
        </div>
      ) : null}
      <ul
        ref={listRef}
        data-customer-thread
        data-revealed={revealed ? "true" : "false"}
        className="m-0 flex min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto overscroll-contain pt-0 pb-4 md:gap-6 [&[data-revealed=false]>li:nth-last-child(n+6)]:max-md:hidden"
      >
        {messages.map((message) => (
          <MessageEntry key={message.id} message={message} />
        ))}
      </ul>
    </div>
  );
}
