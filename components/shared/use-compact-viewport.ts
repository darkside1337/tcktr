"use client";

import { useEffect, useRef, useState } from "react";

// Presentation follows the viewport: compact below 768px. The first update
// only reveals the real viewport after hydration, so a surface opened in that
// window keeps its open state. Later crossings close it, so an open popover
// cannot reappear as a sheet (or the reverse).
export function useCompactViewport(onCross: () => void): boolean {
  const [compact, setCompact] = useState(false);
  const settled = useRef(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => {
      setCompact(query.matches);
      if (settled.current) {
        onCross();
      }
      settled.current = true;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [onCross]);

  return compact;
}
