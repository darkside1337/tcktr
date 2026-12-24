import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SetState<T> = (value: T | ((prev: T) => T)) => void;

const reactState: unknown[] = [];
const reactRefs: Array<{ current: unknown }> = [];
let reactCursor = 0;
let reactRefCursor = 0;
let effectCursor = 0;
const effectSeen = new Set<number>();
const cleanups: Array<() => void> = [];

function resetReact() {
  reactState.length = 0;
  reactRefs.length = 0;
  effectSeen.clear();
  cleanups.length = 0;
}

function renderHook<T>(render: () => T): {
  result: () => T;
  rerender: () => T;
} {
  const run = () => {
    reactCursor = 0;
    reactRefCursor = 0;
    effectCursor = 0;
    return render();
  };
  let current = run();
  return {
    result: () => current,
    rerender: () => {
      current = run();
      return current;
    },
  };
}

vi.mock("react", () => ({
  useState: (initial: unknown) => {
    const index = reactCursor++;
    if (!(index in reactState)) {
      reactState[index] =
        typeof initial === "function" ? (initial as () => unknown)() : initial;
    }
    const setState: SetState<unknown> = (value) => {
      const prev = reactState[index];
      reactState[index] =
        typeof value === "function"
          ? (value as (p: unknown) => unknown)(prev)
          : value;
    };
    return [reactState[index], setState];
  },
  useRef: (initial: unknown) => {
    const index = reactRefCursor++;
    if (!(index in reactRefs)) {
      reactRefs[index] = { current: initial };
    }
    return reactRefs[index];
  },
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => {
    const index = effectCursor++;
    if (effectSeen.has(index)) return;
    effectSeen.add(index);
    const cleanup = fn();
    if (typeof cleanup === "function") cleanups.push(cleanup);
  },
  useMemo: (fn: () => unknown) => fn(),
  useId: () => ":test:",
}));

vi.mock("react-dom", () => ({
  flushSync: (fn: () => void) => fn(),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/lib/i18n/locale", () => ({
  isRtlLocale: () => false,
}));

const mocks = vi.hoisted(() => ({
  createBrowserSupabaseClient: vi.fn(),
  markAllNotificationsReadAction: vi.fn(),
  markNotificationReadAction: vi.fn(),
  fetchNotifications: vi.fn(),
  fetchUnreadCounts: vi.fn(),
}));

vi.mock("@/lib/auth/browser", () => ({
  createBrowserSupabaseClient: mocks.createBrowserSupabaseClient,
}));

vi.mock("@/features/notifications/actions", () => ({
  markAllNotificationsReadAction: mocks.markAllNotificationsReadAction,
  markNotificationReadAction: mocks.markNotificationReadAction,
}));

vi.mock("@/features/notifications/client-reads", () => ({
  fetchNotifications: mocks.fetchNotifications,
  fetchUnreadCounts: mocks.fetchUnreadCounts,
}));

vi.mock("@/features/notifications/realtime", () => ({
  NOTIFICATIONS_REALTIME_TABLE: "notifications",
  notificationsRealtimeFilter: () => "recipient_user_id=eq.u1",
  notificationsRealtimeTopic: () => "topic",
}));

import { useNotifications } from "@/features/notifications/components/use-notifications";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const STALE_UNREAD_ROW = {
  id: "n1",
  type: "ticket.assigned",
  organizationId: "org-1",
  organizationName: "Org",
  ticketNumber: 1,
  href: "/o/org/tickets/1",
  createdAt: "2026-01-01T00:00:00.000Z",
  cursorCreatedAt: "2026-01-01T00:00:00.000000Z",
  readAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  resetReact();

  const channel = {
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
  };
  mocks.createBrowserSupabaseClient.mockReturnValue({
    channel: vi.fn(() => channel),
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
    },
    realtime: { setAuth: vi.fn() },
    removeChannel: vi.fn(),
  });

  mocks.fetchUnreadCounts.mockResolvedValue({ total: 0, organization: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useNotifications markAll", () => {
  it("marks loaded rows in scope read immediately when marking all", async () => {
    const orgRow = {
      ...STALE_UNREAD_ROW,
      id: "n-org",
      organizationId: "org-1",
      readAt: null,
    };
    const otherRow = {
      ...STALE_UNREAD_ROW,
      id: "n-other",
      organizationId: "org-2",
      readAt: null,
    };

    mocks.fetchNotifications.mockResolvedValueOnce([orgRow, otherRow]);
    // Post-markAll refresh.
    mocks.fetchNotifications.mockResolvedValue([]);

    const action = deferred<number>();
    mocks.markAllNotificationsReadAction.mockReturnValue(action.promise);

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 2,
        organizationId: "org-1",
        pageSize: 30,
      }),
    );

    await vi.advanceTimersByTimeAsync(200);

    const mounted = view.rerender();
    expect(mounted.notifications.map((n: any) => n.id)).toEqual([
      "n-org",
      "n-other",
    ]);

    const markAllPromise = mounted.markAll();

    const pending = view.rerender();
    expect(
      pending.notifications.map((n: any) => [n.id, n.readAt !== null]),
    ).toEqual([
      ["n-org", true],
      ["n-other", false],
    ]);
    // Optimistic: the loaded in-scope unread row's count is decremented at once.
    expect(pending.unreadCount).toBe(1);
    expect(pending.organizationUnreadCount).toBe(0);

    action.resolve(1);
    await markAllPromise;
    await Promise.resolve();
    await Promise.resolve();

    // Final reconciliation: refresh settles the authoritative counts.
    const settled = view.rerender();
    expect(settled.unreadCount).toBe(0);
    expect(settled.organizationUnreadCount).toBe(0);
  });

  it("does not let a stale in-flight list response overwrite mark-all state", async () => {
    // Mount refresh is in flight (stale relative to the mark-all action).
    const staleList = deferred<any[]>();
    mocks.fetchNotifications.mockImplementationOnce(() => staleList.promise);
    // The refresh triggered by markAll's finally block resolves immediately.
    mocks.fetchNotifications.mockResolvedValue([]);

    const action = deferred<number>();
    mocks.markAllNotificationsReadAction.mockReturnValue(action.promise);

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 5,
        organizationId: "org-1",
        pageSize: 30,
      }),
    );

    // Run the mount refresh scheduled by the subscription effect.
    await vi.advanceTimersByTimeAsync(200);

    const mounted = view.rerender();
    const markAllPromise = mounted.markAll();

    // While mark-all is awaiting the action, the stale list response arrives.
    staleList.resolve([STALE_UNREAD_ROW]);
    await Promise.resolve();
    await Promise.resolve();

    // The stale response must not resurrect unread rows/counts.
    expect(reactState[0]).toEqual([]);
    expect(reactState[1]).toBe(5);
    expect(reactState[2]).toBe(0);

    action.resolve(2);
    await markAllPromise;
    await Promise.resolve();
    await Promise.resolve();

    const after = view.rerender();
    expect(after.notifications).toEqual([]);
    expect(after.unreadCount).toBe(0);
    expect(after.organizationUnreadCount).toBe(0);
  });
});
