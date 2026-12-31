"use client";

import { useEffect, useRef } from "react";
import { clearStaleDemoTourCookieAction } from "@/features/demo/server/tour-actions";

// Renders nothing; clears a stale/mismatched demo tour cookie once on mount
// through a server action that re-validates the active demo context. The ref
// guard prevents repeated invocations and render loops.
export function StaleTourCookieClear() {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    void clearStaleDemoTourCookieAction().catch(() => {});
  }, []);
  return null;
}
