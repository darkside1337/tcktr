import type * as React from "react";

// A dialog is modal: Tab must never reach the scrim or the page behind it.
// Base UI renders its own focus guards, but they move focus on the next frame,
// so a fast Tab can step onto a guard, then the body, then the page before the
// guard catches up. This synchronous trap closes that gap at the keyboard
// boundary instead of relying on the deferred guard.
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export function tabbableWithin(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((element) => {
    if (element.getAttribute("aria-hidden") === "true") {
      return false;
    }
    const style = getComputedStyle(element);
    return (
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      element.getClientRects().length > 0
    );
  });
}

// Pure decision so the wrap rule can be tested without a DOM: the index to
// move focus to, or null when the browser's default Tab already stays inside.
export function trapTabTarget({
  key,
  shiftKey,
  currentIndex,
  count,
}: {
  key: string;
  shiftKey: boolean;
  currentIndex: number;
  count: number;
}): number | null {
  if (key !== "Tab" || count === 0) {
    return null;
  }
  if (currentIndex === -1) {
    return shiftKey ? count - 1 : 0;
  }
  if (!shiftKey && currentIndex === count - 1) {
    return 0;
  }
  if (shiftKey && currentIndex === 0) {
    return count - 1;
  }
  return null;
}

export function trapTabKey(event: React.KeyboardEvent<HTMLElement>): void {
  if (event.key !== "Tab" || event.defaultPrevented) {
    return;
  }
  const container = event.currentTarget;
  if (!(container instanceof HTMLElement)) {
    return;
  }
  const controls = tabbableWithin(container);
  const currentIndex = controls.findIndex(
    (control) => control === document.activeElement,
  );
  const target = trapTabTarget({
    key: event.key,
    shiftKey: event.shiftKey,
    currentIndex,
    count: controls.length,
  });
  if (target === null) {
    return;
  }
  event.preventDefault();
  controls[target]?.focus();
}
