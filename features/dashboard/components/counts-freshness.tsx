"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  checkTicketCountsRevisionAction,
  demoCheckTicketCountsRevisionAction,
} from "@/features/dashboard/actions";
import { isCountsRevisionStale } from "@/features/dashboard/domain";
import {
  canProbeCounts,
  isCountsNoticeStale,
  isCurrentCountsProbe,
  type CountsStaleAt,
} from "./counts-freshness-state";
import { StaleCountsNotice } from "./stale-counts-notice";

const CHECK_INTERVAL_MS = 30_000;

type CountsFreshnessProps = {
  organizationSlug: string;
  revision: string;
  updatedAt: string;
  // Id of the control that takes focus after a refresh on pages without a
  // StatCard (P-08 has none). Without it focus would fall to <body>.
  fallbackFocusId?: string;
  children?: React.ReactNode;
};

// Owns the stale-counts check and the refresh transition for P-16 and P-08.
// It probes only the aggregate revision: a null, failed or rejected check is
// silent and keeps the last counts on screen.
export function CountsFreshness({
  organizationSlug,
  revision,
  updatedAt,
  fallbackFocusId,
  children,
}: CountsFreshnessProps) {
  const router = useRouter();
  const mode = useWorkspaceMode();
  const t = useTranslations("Dashboard.freshness");
  const [staleAt, setStaleAt] = useState<CountsStaleAt | null>(null);
  const [isPending, startTransition] = useTransition();
  const wrapper = useRef<HTMLDivElement>(null);
  const announcer = useRef<HTMLSpanElement>(null);
  const checkInFlight = useRef(false);
  const generation = useRef(0);
  const refreshPending = useRef(false);
  const refreshRequested = useRef(false);

  // The checked revision only counts while the page props it was checked
  // against are still current: a refresh changes updatedAt, which retires the
  // notice without a second state write.
  const stale = isCountsNoticeStale(staleAt, revision, updatedAt);

  // The mount-ready attribute gives the e2e suite a deterministic hydration
  // signal instead of a sleep.
  useEffect(() => {
    wrapper.current?.setAttribute("data-counts-ready", "true");
  }, []);

  const check = useCallback(async () => {
    if (!canProbeCounts(checkInFlight.current, refreshPending.current)) return;
    const startedAt = ++generation.current;
    checkInFlight.current = true;
    const pageRevision = revision;
    const pageUpdatedAt = updatedAt;
    try {
      const result = await (
        mode === "demo"
          ? demoCheckTicketCountsRevisionAction
          : checkTicketCountsRevisionAction
      )(organizationSlug);
      if (!isCurrentCountsProbe(startedAt, generation.current)) return;
      if (result && isCountsRevisionStale(pageRevision, result.revision)) {
        setStaleAt({ revision: result.revision, updatedAt: pageUpdatedAt });
      }
    } catch {
      // A failed check is silent; the next focus or interval retries.
    } finally {
      if (isCurrentCountsProbe(startedAt, generation.current)) {
        checkInFlight.current = false;
      }
    }
  }, [mode, organizationSlug, revision, updatedAt]);

  useEffect(() => {
    const onFocus = () => {
      void check();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, CHECK_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [check]);

  const refresh = () => {
    if (refreshPending.current) return;
    refreshPending.current = true;
    refreshRequested.current = true;
    startTransition(() => {
      router.refresh();
    });
  };

  // After the refresh commits: restore focus to the first card and announce
  // the result. The notice itself is already retired by the new updatedAt.
  // Pages without cards (P-08) name a fallback control; the wrapper is the
  // last resort so focus never falls back to <body>.
  useEffect(() => {
    if (isPending) return;
    refreshPending.current = false;
    if (!refreshRequested.current) return;
    refreshRequested.current = false;
    const card = document.querySelector<HTMLElement>("[data-stat-card]");
    if (card) {
      card.focus();
    } else {
      const fallback = fallbackFocusId
        ? document.getElementById(fallbackFocusId)
        : null;
      (fallback ?? wrapper.current)?.focus({ preventScroll: true });
    }
    if (announcer.current) announcer.current.textContent = t("refreshed");
  }, [fallbackFocusId, isPending, t]);

  return (
    <div
      ref={wrapper}
      data-counts-freshness
      data-counts-ready="false"
      tabIndex={-1}
      className="flex flex-col gap-4"
    >
      <span
        ref={announcer}
        role="status"
        aria-live="polite"
        className="sr-only"
        data-counts-announcer
      />
      <StaleCountsNotice
        updatedAt={updatedAt}
        stale={stale}
        pending={isPending}
        onRefresh={refresh}
      />
      {children}
    </div>
  );
}
