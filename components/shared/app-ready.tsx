"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { APP_READY_ATTRIBUTE, appReadyRoute } from "@/lib/app-ready";

// Writes the app-owned hydration marker the e2e suite waits on. A client
// effect owns it, so its presence proves React hydrated this document; the
// value is the committed URL, so neither a pathname nor a search-param
// navigation can pass with the previous route's marker.
//
// This does not prove that every streamed segment behind a loading boundary
// has finished: the marker can commit while a `loading.tsx` fallback is still
// on screen. A caller that needs a specific control also waits on that control
// (`waitForHydration`), which is the only reliable proof for that subtree.
export function AppReady() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    const route = appReadyRoute(pathname, search);
    const mark = () =>
      document.documentElement.setAttribute(APP_READY_ATTRIBUTE, route);
    // A streamed document keeps arriving after the first effects run; load is
    // the browser's last document-level event. Segments streamed after it are
    // covered by a caller's own locator wait.
    if (document.readyState === "complete") {
      mark();
      return;
    }
    window.addEventListener("load", mark, { once: true });
    return () => window.removeEventListener("load", mark);
  }, [pathname, search]);

  return null;
}
