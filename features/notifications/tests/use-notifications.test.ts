import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SetState<T> = (value: T | ((prev: T) => T)) => void;

const reactState: unknown[] = [];
const reactRefs: Array<{ current: unknown }> = [];
const reactCallbacks: Array<{ value: unknown; deps?: readonly unknown[] }> = [];
const reactMemos: Array<{ value: unknown; deps?: readonly unknown[] }> = [];
const reactEffects: Array<{
  deps?: readonly unknown[];
  cleanup?: () => void;
}> = [];
let reactCursor = 0;
let reactRefCursor = 0;
let reactCallbackCursor = 0;
let reactMemoCursor = 0;
let effectCursor = 0;

function depsEqual(
  previous: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  return (
    previous !== undefined &&
    next !== undefined &&
    previous.length === next.length &&
    previous.every((value, index) => Object.is(value, next[index]))
  );
}

function resetReact() {
  reactState.length = 0;
  reactRefs.length = 0;
  reactCallbacks.length = 0;
  reactMemos.length = 0;
  reactEffects.length = 0;
}

function renderHook<T>(render: () => T): {
  result: () => T;
  rerender: () => T;
  unmount: () => void;
} {
  const run = () => {
    reactCursor = 0;
    reactRefCursor = 0;
    reactCallbackCursor = 0;
    reactMemoCursor = 0;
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
    unmount: () => {
      for (let index = reactEffects.length - 1; index >= 0; index -= 1) {
        reactEffects[index]?.cleanup?.();
        if (reactEffects[index]) {
          reactEffects[index].cleanup = undefined;
        }
      }
    },
  };
}

const intl = vi.hoisted(() => ({ t: (key: string) => key }));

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
  useCallback: (fn: unknown, deps?: readonly unknown[]) => {
    const index = reactCallbackCursor++;
    const previous = reactCallbacks[index];
    if (previous && depsEqual(previous.deps, deps)) {
      return previous.value;
    }
    reactCallbacks[index] = { value: fn, deps };
    return fn;
  },
  useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
    const index = effectCursor++;
    const previous = reactEffects[index];
    if (previous && depsEqual(previous.deps, deps)) return;
    previous?.cleanup?.();
    const cleanup = fn();
    reactEffects[index] = {
      deps,
      cleanup: typeof cleanup === "function" ? cleanup : undefined,
    };
  },
  useMemo: (fn: () => unknown, deps?: readonly unknown[]) => {
    const index = reactMemoCursor++;
    const previous = reactMemos[index];
    if (previous && depsEqual(previous.deps, deps)) {
      return previous.value;
    }
    const value = fn();
    reactMemos[index] = { value, deps };
    return value;
  },
  useId: () => ":test:",
}));

vi.mock("react-dom", () => ({
  flushSync: (fn: () => void) => fn(),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => intl.t,
}));

vi.mock("@/lib/i18n/locale", () => ({
  isRtlLocale: () => false,
}));

const mocks = vi.hoisted(() => ({
  getRealBrowserSupabaseClient: vi.fn(),
  getDemoBrowserSupabaseClient: vi.fn(),
  markAllNotificationsReadAction: vi.fn(),
  markNotificationReadAction: vi.fn(),
  demoMarkAllNotificationsReadAction: vi.fn(),
  demoMarkNotificationReadAction: vi.fn(),
  fetchNotifications: vi.fn(),
  fetchUnreadCounts: vi.fn(),
  mode: "real" as "real" | "demo",
  channel: vi.fn(),
  removeChannel: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  setAuth: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("@/lib/auth/browser", () => ({
  getRealBrowserSupabaseClient: mocks.getRealBrowserSupabaseClient,
  getDemoBrowserSupabaseClient: mocks.getDemoBrowserSupabaseClient,
}));

vi.mock("@/components/shared/workspace-mode", () => ({
  useWorkspaceMode: () => mocks.mode,
}));

vi.mock("@/features/notifications/actions", () => ({
  markAllNotificationsReadAction: mocks.markAllNotificationsReadAction,
  markNotificationReadAction: mocks.markNotificationReadAction,
  demoMarkAllNotificationsReadAction: mocks.demoMarkAllNotificationsReadAction,
  demoMarkNotificationReadAction: mocks.demoMarkNotificationReadAction,
}));

vi.mock("@/features/notifications/client-reads", () => ({
  fetchNotifications: mocks.fetchNotifications,
  fetchUnreadCounts: mocks.fetchUnreadCounts,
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
  vi.resetAllMocks();
  vi.useFakeTimers();
  resetReact();
  mocks.mode = "real";

  const channels = new Map<string, unknown>();
  mocks.channel.mockImplementation((topic: string) => {
    const existing = channels.get(topic);
    if (existing) return existing;
    const channel = {
      topic,
      leaving: false,
      subscribed: false,
      on: vi.fn(),
      subscribe: vi.fn(),
    };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockImplementation(() => {
      if (!channel.leaving) {
        channel.subscribed = true;
      }
      return channel;
    });
    channels.set(topic, channel);
    return channel;
  });
  mocks.removeChannel.mockImplementation(async (channel: unknown) => {
    const leaving = channel as { topic: string; leaving: boolean };
    leaving.leaving = true;
    await Promise.resolve();
    if (channels.get(leaving.topic) === channel) {
      channels.delete(leaving.topic);
    }
  });
  mocks.getSession.mockResolvedValue({ data: { session: null } });
  mocks.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: mocks.unsubscribe } },
  });
  const browserClient = {
    channel: mocks.channel,
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    realtime: { setAuth: mocks.setAuth },
    removeChannel: mocks.removeChannel,
  };
  mocks.getRealBrowserSupabaseClient.mockReturnValue(browserClient);
  mocks.getDemoBrowserSupabaseClient.mockReturnValue(browserClient);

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

    const action = deferred<{ status: "ok"; marked: number }>();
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

    action.resolve({ status: "ok", marked: 1 });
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

    const action = deferred<{ status: "ok"; marked: number }>();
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

    action.resolve({ status: "ok", marked: 2 });
    await markAllPromise;
    await Promise.resolve();
    await Promise.resolve();

    const after = view.rerender();
    expect(after.notifications).toEqual([]);
    expect(after.unreadCount).toBe(0);
    expect(after.organizationUnreadCount).toBe(0);
  });

  it("restores loaded rows and counts and announces when mark-all and its refresh reject", async () => {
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
    mocks.fetchNotifications
      .mockResolvedValueOnce([orgRow, otherRow])
      .mockRejectedValueOnce(new Error("refresh failed"));
    const action = deferred<{ status: "ok"; marked: number }>();
    mocks.markAllNotificationsReadAction.mockReturnValue(action.promise);

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 5,
        organizationId: "org-1",
        pageSize: 30,
      }),
    );
    await vi.advanceTimersByTimeAsync(200);
    const mounted = view.rerender();
    expect(mounted.unreadCount).toBe(2);
    expect(mounted.organizationUnreadCount).toBe(1);

    const markAllPromise = mounted.markAll();
    const optimistic = view.rerender();
    expect(
      optimistic.notifications.map((n: any) => [n.id, n.readAt !== null]),
    ).toEqual([
      ["n-org", true],
      ["n-other", false],
    ]);
    expect(optimistic.unreadCount).toBe(1);
    expect(optimistic.organizationUnreadCount).toBe(0);

    action.reject(new Error("action failed"));
    await markAllPromise;
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);

    const settled = view.rerender();
    expect(
      settled.notifications.map((n: any) => [n.id, n.readAt !== null]),
    ).toEqual([
      ["n-org", false],
      ["n-other", false],
    ]);
    expect(settled.unreadCount).toBe(2);
    expect(settled.organizationUnreadCount).toBe(1);
    expect(settled.status).toBe("error");
    expect(settled.announcement).toBe("live.markAllFailed");
  });

  it("rolls back and announces session expiry when mark-all returns unauthenticated", async () => {
    const orgRow = {
      ...STALE_UNREAD_ROW,
      id: "n-org",
      organizationId: "org-1",
      readAt: null,
    };
    mocks.fetchNotifications
      .mockResolvedValueOnce([orgRow])
      .mockRejectedValueOnce(new Error("refresh failed"));
    const action = deferred<{ status: "unauthenticated" }>();
    mocks.markAllNotificationsReadAction.mockReturnValue(action.promise);

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 1,
        organizationId: "org-1",
        pageSize: 30,
      }),
    );
    await vi.advanceTimersByTimeAsync(200);
    const mounted = view.rerender();
    const markAllPromise = mounted.markAll();
    action.resolve({ status: "unauthenticated" });
    await markAllPromise;
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);

    const settled = view.rerender();
    expect(settled.notifications[0].readAt).toBeNull();
    expect(settled.unreadCount).toBe(1);
    expect(settled.organizationUnreadCount).toBe(1);
    expect(settled.announcement).toBe("Errors.sessionExpired");
  });
});

describe("useNotifications markOne", () => {
  it("restores the row and counts and announces when mark-one and its refresh reject", async () => {
    mocks.fetchNotifications
      .mockResolvedValueOnce([STALE_UNREAD_ROW])
      .mockRejectedValueOnce(new Error("refresh failed"));
    const action = deferred<{ status: "ok"; changed: boolean }>();
    mocks.markNotificationReadAction.mockReturnValue(action.promise);

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 1,
        organizationId: "org-1",
        pageSize: 30,
      }),
    );
    await vi.advanceTimersByTimeAsync(200);
    const mounted = view.rerender();
    expect(mounted.unreadCount).toBe(1);
    expect(mounted.organizationUnreadCount).toBe(1);

    const markOnePromise = mounted.markOne("n1");
    const optimistic = view.rerender();
    expect(optimistic.notifications[0].readAt).not.toBeNull();
    expect(optimistic.unreadCount).toBe(0);
    expect(optimistic.organizationUnreadCount).toBe(0);

    action.reject(new Error("action failed"));
    await markOnePromise;
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);

    const settled = view.rerender();
    expect(settled.notifications[0].readAt).toBeNull();
    expect(settled.unreadCount).toBe(1);
    expect(settled.organizationUnreadCount).toBe(1);
    expect(settled.status).toBe("error");
    expect(settled.announcement).toBe("live.markAllFailed");
  });

  it("rolls back and announces session expiry when mark-one returns unauthenticated", async () => {
    mocks.fetchNotifications
      .mockResolvedValueOnce([STALE_UNREAD_ROW])
      .mockRejectedValueOnce(new Error("refresh failed"));
    const action = deferred<{ status: "unauthenticated" }>();
    mocks.markNotificationReadAction.mockReturnValue(action.promise);

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 1,
        organizationId: "org-1",
        pageSize: 30,
      }),
    );
    await vi.advanceTimersByTimeAsync(200);
    const mounted = view.rerender();
    const markOnePromise = mounted.markOne("n1");
    action.resolve({ status: "unauthenticated" });
    await markOnePromise;
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);

    const settled = view.rerender();
    expect(settled.notifications[0].readAt).toBeNull();
    expect(settled.unreadCount).toBe(1);
    expect(settled.organizationUnreadCount).toBe(1);
    expect(settled.announcement).toBe("Errors.sessionExpired");
  });
});

describe("useNotifications Realtime subscriptions", () => {
  it("gives each effect setup a fresh channel topic instead of reusing a leaving channel", async () => {
    mocks.fetchNotifications.mockResolvedValue([]);
    let organizationId: string | undefined = "org-1";
    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 0,
        organizationId,
        pageSize: 30,
      }),
    );
    await vi.advanceTimersByTimeAsync(200);

    expect(mocks.channel).toHaveBeenCalledTimes(1);
    const firstTopic = mocks.channel.mock.calls[0][0];
    const firstChannel = mocks.channel.mock.results[0].value as {
      leaving: boolean;
      subscribed: boolean;
    };
    expect(firstTopic).toMatch(/^notifications-u1-/);
    expect(firstChannel.subscribed).toBe(true);

    organizationId = "org-2";
    view.rerender();
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.removeChannel).toHaveBeenCalledWith(firstChannel);
    expect(firstChannel.leaving).toBe(true);
    expect(mocks.channel).toHaveBeenCalledTimes(2);
    const secondTopic = mocks.channel.mock.calls[1][0];
    const secondChannel = mocks.channel.mock.results[1].value as {
      leaving: boolean;
      subscribed: boolean;
    };
    expect(secondTopic).toMatch(/^notifications-u1-/);
    expect(secondTopic).not.toBe(firstTopic);
    expect(secondChannel).not.toBe(firstChannel);
    expect(secondChannel.leaving).toBe(false);
    expect(secondChannel.subscribed).toBe(true);
  });

  it("uses the demo browser client, demo API reads and demo mark actions in demo workspace mode", async () => {
    mocks.mode = "demo";
    mocks.fetchNotifications.mockResolvedValue([]);
    mocks.demoMarkNotificationReadAction.mockResolvedValue({
      status: "ok",
      changed: true,
    });

    const view = renderHook(() =>
      useNotifications({
        userId: "u1",
        initialUnreadCount: 0,
        organizationId: "org-demo",
        pageSize: 30,
      }),
    );
    await vi.advanceTimersByTimeAsync(200);

    expect(mocks.getDemoBrowserSupabaseClient).toHaveBeenCalled();
    expect(mocks.getRealBrowserSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.fetchNotifications).toHaveBeenCalledWith(
      { limit: 30 },
      expect.any(AbortSignal),
      "demo",
    );

    const row = {
      ...STALE_UNREAD_ROW,
      id: "n-demo",
      organizationId: "org-demo",
      readAt: null,
    };
    mocks.fetchNotifications.mockResolvedValue([row]);
    const mounted = view.rerender();
    await mounted.retry();
    await vi.advanceTimersByTimeAsync(0);
    const refreshed = view.rerender();
    await refreshed.markOne("n-demo");
    expect(mocks.demoMarkNotificationReadAction).toHaveBeenCalledWith("n-demo");
    expect(mocks.markNotificationReadAction).not.toHaveBeenCalled();
  });
});
