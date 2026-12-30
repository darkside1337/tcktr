import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEMO_EXPIRED_REDIRECT_URL,
  DEMO_EXPIRY_REDIRECT_DELAY_MS,
  DemoSessionProvider,
  clampDemoSeconds,
  createDemoExpiryRedirect,
  nextDemoRemaining,
  startDemoCountdown,
  useDemoSession,
} from "@/features/demo/components/demo-session";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

function SessionProbe() {
  const session = useDemoSession();
  return (
    <output data-probe="">
      {session.remainingSeconds}|{String(session.expired)}
    </output>
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("DemoSession context", () => {
  it("falls back to a non-expired zero session without a provider", () => {
    const html = renderToStaticMarkup(<SessionProbe />);

    expect(html).toContain("0|false");
  });

  it("renders children and one polite status region without announcing before expiry", () => {
    const html = renderToStaticMarkup(
      <DemoSessionProvider initialRemainingSeconds={3462}>
        <SessionProbe />
      </DemoSessionProvider>,
    );

    expect(html).toContain("3462|false");
    expect(html).toContain('data-probe=""');
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
    expect(html).toMatch(
      /<p(?=[^>]*\brole="status")(?=[^>]*\baria-live="polite")(?=[^>]*\baria-atomic="true")(?=[^>]*\bclass="sr-only")[^>]*><\/p>/,
    );
    expect(html).not.toContain(en("Demo.tour.expiryAnnouncement"));
  });

  it("clamps the server-provided initial seconds and announces once when already expired", () => {
    const floored = renderToStaticMarkup(
      <DemoSessionProvider initialRemainingSeconds={2.9}>
        <SessionProbe />
      </DemoSessionProvider>,
    );
    expect(floored).toContain("2|false");

    const html = renderToStaticMarkup(
      <DemoSessionProvider initialRemainingSeconds={0}>
        <SessionProbe />
      </DemoSessionProvider>,
    );
    expect(html).toContain("0|true");
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html.split(en("Demo.tour.expiryAnnouncement")).length - 1).toBe(1);
  });
});

describe("DemoSession countdown helpers", () => {
  it("clamps seconds and decrements without going below zero", () => {
    expect(clampDemoSeconds(3462.9)).toBe(3462);
    expect(clampDemoSeconds(-4)).toBe(0);
    expect(clampDemoSeconds(Number.NaN)).toBe(0);
    expect(clampDemoSeconds(Number.POSITIVE_INFINITY)).toBe(0);
    expect(nextDemoRemaining(2)).toBe(1);
    expect(nextDemoRemaining(1)).toBe(0);
    expect(nextDemoRemaining(0)).toBe(0);
  });

  it("ticks once per second from the server initial value and stops on cleanup", () => {
    vi.useFakeTimers();
    let remaining = 2;
    let expired = false;
    const ticks: number[] = [];
    const stop = startDemoCountdown(() => {
      remaining = nextDemoRemaining(remaining);
      expired = remaining <= 0;
      ticks.push(remaining);
    });

    vi.advanceTimersByTime(999);
    expect(ticks).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(ticks).toEqual([1]);
    expect(expired).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(ticks).toEqual([1, 0]);
    expect(expired).toBe(true);

    vi.advanceTimersByTime(5000);
    expect(ticks).toEqual([1, 0, 0, 0, 0, 0, 0]);

    stop();
    const count = ticks.length;
    vi.advanceTimersByTime(5000);
    expect(ticks).toHaveLength(count);
  });
});

describe("DemoSession expiry redirect", () => {
  it("waits the delay and redirects once to the lobby expired state", () => {
    vi.useFakeTimers();
    const replace = vi.fn();
    const redirect = createDemoExpiryRedirect(replace);

    redirect.schedule();
    vi.advanceTimersByTime(DEMO_EXPIRY_REDIRECT_DELAY_MS - 1);
    expect(replace).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(DEMO_EXPIRED_REDIRECT_URL);
    expect(DEMO_EXPIRED_REDIRECT_URL).toBe("/demo?demo=expired");

    redirect.schedule();
    vi.advanceTimersByTime(DEMO_EXPIRY_REDIRECT_DELAY_MS * 4);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("survives a StrictMode cleanup and re-schedule before firing", () => {
    vi.useFakeTimers();
    const replace = vi.fn();
    const redirect = createDemoExpiryRedirect(replace);

    const cleanup = redirect.schedule();
    vi.advanceTimersByTime(200);
    cleanup();
    vi.advanceTimersByTime(DEMO_EXPIRY_REDIRECT_DELAY_MS * 2);
    expect(replace).not.toHaveBeenCalled();

    const cleanupAgain = redirect.schedule();
    vi.advanceTimersByTime(DEMO_EXPIRY_REDIRECT_DELAY_MS);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/demo?demo=expired");

    cleanupAgain();
    vi.advanceTimersByTime(DEMO_EXPIRY_REDIRECT_DELAY_MS * 2);
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
