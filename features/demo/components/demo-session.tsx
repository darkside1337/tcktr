"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";

export type DemoSessionValue = {
  readonly remainingSeconds: number;
  readonly expired: boolean;
};

export const DEMO_EXPIRED_REDIRECT_URL = "/demo?demo=expired";
export const DEMO_EXPIRY_REDIRECT_DELAY_MS = 500;

const DEFAULT_DEMO_SESSION: DemoSessionValue = {
  remainingSeconds: 0,
  expired: false,
};

const DemoSessionContext =
  createContext<DemoSessionValue>(DEFAULT_DEMO_SESSION);

export function clampDemoSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) {
    return 0;
  }
  return Math.max(0, Math.floor(seconds));
}

export function nextDemoRemaining(current: number): number {
  return Math.max(0, current - 1);
}

export function startDemoCountdown(
  onTick: () => void,
  intervalMs = 1000,
): () => void {
  const timer = globalThis.setInterval(onTick, intervalMs);
  return () => globalThis.clearInterval(timer);
}

export function createDemoExpiryRedirect(replace: (url: string) => void) {
  let redirected = false;
  let pending: ReturnType<typeof setTimeout> | null = null;

  return {
    schedule(delayMs = DEMO_EXPIRY_REDIRECT_DELAY_MS): () => void {
      if (redirected || pending !== null) {
        return () => {};
      }
      pending = globalThis.setTimeout(() => {
        pending = null;
        if (redirected) {
          return;
        }
        redirected = true;
        replace(DEMO_EXPIRED_REDIRECT_URL);
      }, delayMs);
      return () => {
        if (pending !== null) {
          globalThis.clearTimeout(pending);
          pending = null;
        }
      };
    },
  };
}

export function DemoSessionProvider({
  initialRemainingSeconds,
  children,
}: {
  initialRemainingSeconds: number;
  children: ReactNode;
}) {
  const t = useTranslations();
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    clampDemoSeconds(initialRemainingSeconds),
  );
  const expired = remainingSeconds <= 0;
  const redirectRef = useRef<ReturnType<
    typeof createDemoExpiryRedirect
  > | null>(null);
  if (redirectRef.current === null) {
    redirectRef.current = createDemoExpiryRedirect((url) =>
      window.location.replace(url),
    );
  }

  useEffect(() => {
    if (expired) {
      return;
    }
    return startDemoCountdown(() => {
      setRemainingSeconds((current) => nextDemoRemaining(current));
    });
  }, [expired]);

  useEffect(() => {
    if (!expired) {
      return;
    }
    return redirectRef.current?.schedule();
  }, [expired]);

  const contextValue = useMemo(
    () => ({ remainingSeconds, expired }),
    [remainingSeconds, expired],
  );

  return (
    <DemoSessionContext.Provider value={contextValue}>
      {children}
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {expired ? t("Demo.tour.expiryAnnouncement") : ""}
      </p>
    </DemoSessionContext.Provider>
  );
}

export function useDemoSession(): DemoSessionValue {
  return useContext(DemoSessionContext);
}
