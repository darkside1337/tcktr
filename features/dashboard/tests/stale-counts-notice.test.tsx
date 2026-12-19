import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StaleCountsNotice } from "@/features/dashboard/components/stale-counts-notice";

const UPDATED_AT = "2026-12-18T09:41:00.000Z";
const WARNING =
  "A teammate changed tickets since this page loaded. These counts may be out of date.";

function findClickHandler(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const handler = findClickHandler(child);
      if (handler) return handler;
    }
    return undefined;
  }
  if (!isValidElement(node)) {
    return undefined;
  }
  const props = node.props as Record<string, unknown>;
  if (typeof props.onClick === "function") {
    return props.onClick as () => void;
  }
  for (const value of Object.values(props)) {
    const handler = findClickHandler(value as ReactNode);
    if (handler) return handler;
  }
  return undefined;
}

describe("StaleCountsNotice", () => {
  it("keeps a persistent, non-blocking live region when not stale", () => {
    const html = renderToStaticMarkup(
      <StaleCountsNotice updatedAt={UPDATED_AT} stale={false} />,
    );

    expect(html).toContain('data-stale="false"');
    expect(html).toContain('role="status"');
    expect(html).toContain("data-stale-counts-live");
    // Mounted but silent: no warning, no timestamp, no refresh control.
    expect(html).not.toContain(WARNING);
    expect(html).not.toContain("Updated");
    expect(html).not.toContain("Refresh counts");
  });

  it("warns with the page-read time and a refresh control when stale", () => {
    const html = renderToStaticMarkup(
      <StaleCountsNotice updatedAt={UPDATED_AT} stale />,
    );

    expect(html).toContain('data-stale="true"');
    expect(html).toContain(`dateTime="${UPDATED_AT}"`);
    expect(html).toContain("Updated 09:41");
    expect(html).toContain(WARNING);
    expect(html).toContain("Refresh counts");
  });

  it("keeps the live region outside the refresh control", () => {
    const html = renderToStaticMarkup(
      <StaleCountsNotice updatedAt={UPDATED_AT} stale />,
    );
    const liveRegion = html.indexOf('role="status"');
    const control = html.indexOf("Refresh counts");

    expect(liveRegion).toBeGreaterThanOrEqual(0);
    expect(control).toBeGreaterThan(liveRegion);
  });

  it("marks the control busy and disabled while a refresh is pending", () => {
    const html = renderToStaticMarkup(
      <StaleCountsNotice updatedAt={UPDATED_AT} stale pending />,
    );

    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-busy="true"');
  });

  it("leaves the control enabled when no refresh is pending", () => {
    const html = renderToStaticMarkup(
      <StaleCountsNotice updatedAt={UPDATED_AT} stale />,
    );

    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toContain('aria-busy="true"');
  });

  it("ignores activation while pending and forwards it otherwise", () => {
    const pendingRefresh = vi.fn();
    const pendingHandler = findClickHandler(
      StaleCountsNotice({
        updatedAt: UPDATED_AT,
        stale: true,
        pending: true,
        onRefresh: pendingRefresh,
      }),
    );
    pendingHandler?.();
    expect(pendingRefresh).not.toHaveBeenCalled();

    const readyRefresh = vi.fn();
    const readyHandler = findClickHandler(
      StaleCountsNotice({
        updatedAt: UPDATED_AT,
        stale: true,
        onRefresh: readyRefresh,
      }),
    );
    readyHandler?.();
    expect(readyRefresh).toHaveBeenCalledTimes(1);
  });
});
