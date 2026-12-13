"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Next resolves a nested notFound() inside the page branch, so the root
// not-found metadata never reaches that document and the root title survives.
// The boundary still renders with no params, so the one thing left is the URL:
// set the P-21 title from it once the boundary is on screen.
function titleFor(pathname: string): string {
  if (/^\/o\/[^/]+\/tickets\/[^/]+\/?$/.test(pathname)) {
    return "Ticket not available · Tcktr";
  }
  if (pathname.startsWith("/o/")) {
    return "No access · Tcktr";
  }
  return "Page not found · Tcktr";
}

export function P21Title() {
  const pathname = usePathname();

  useEffect(() => {
    const wanted = titleFor(pathname);
    const apply = () => {
      if (document.title !== wanted) {
        document.title = wanted;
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
  }, [pathname]);

  return null;
}
