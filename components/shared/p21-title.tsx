"use client";

import { useEffect } from "react";

// Next resolves a nested notFound() inside the page branch, so the root
// not-found metadata never reaches that document and the root title survives.
// The boundary cannot see params or claims, but the server already resolved the
// claims/role-aware P-21 title from the pathname header; the client re-applies
// exactly that value instead of guessing a different one from the URL alone.
export function P21Title({ title }: { title: string }) {
  useEffect(() => {
    const apply = () => {
      if (document.title !== title) {
        document.title = title;
      }
    };

    apply();
    // Next re-applies the segment title after hydration; keep the P-21 title
    // while this boundary is mounted, without racing it on a timer.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [title]);

  return null;
}
