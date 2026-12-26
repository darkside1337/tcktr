"use client";

import { useEffect } from "react";

export function TourFocus({ targetId }: { targetId: string }) {
  useEffect(() => {
    document.getElementById(targetId)?.focus({ preventScroll: true });

    const url = new URL(window.location.href);
    if (url.searchParams.get("tour") === "continue") {
      url.searchParams.delete("tour");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  }, [targetId]);

  return null;
}
