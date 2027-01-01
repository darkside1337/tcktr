import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SetState<T> = (value: T | ((prev: T) => T)) => void;

const reactState: unknown[] = [];
const reactRefs: Array<{ current: unknown }> = [];
const reactCallbacks: Array<{ value: unknown; deps?: readonly unknown[] }> = [];
const reactEffects: Array<{
  deps?: readonly unknown[];
  cleanup?: () => void;
}> = [];
let reactCursor = 0;
let reactRefCursor = 0;
let reactCallbackCursor = 0;
let effectCursor = 0;
let refWritesDuringUpdater = 0;
let trackingUpdater = false;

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
  reactEffects.length = 0;
  refWritesDuringUpdater = 0;
  trackingUpdater = false;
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

const intl = vi.hoisted(() => ({
  t: (key: string) => {
    const messages: Record<string, string> = {
      loadedEarlier: "Earlier replies loaded",
      noEarlier: "No earlier replies",
      loadFailure: "Earlier replies could not be loaded. Try again.",
    };
    return messages[key] ?? key;
  },
}));

const mocks = vi.hoisted(() => ({
  mode: "real" as "real" | "demo",
  loadEarlierRepliesAction: vi.fn(),
  demoLoadEarlierRepliesAction: vi.fn(),
  transitionPromises: [] as Array<Promise<void>>,
}));

vi.mock("react", () => ({
  useState: (initial: unknown) => {
    const index = reactCursor++;
    if (!(index in reactState)) {
      reactState[index] =
        typeof initial === "function" ? (initial as () => unknown)() : initial;
    }
    const setState: SetState<unknown> = (value) => {
      const prev = reactState[index];
      if (typeof value === "function") {
        trackingUpdater = true;
        refWritesDuringUpdater = 0;
        try {
          reactState[index] = (value as (p: unknown) => unknown)(prev);
        } finally {
          trackingUpdater = false;
        }
      } else {
        reactState[index] = value;
      }
    };
    return [reactState[index], setState];
  },
  useRef: (initial: unknown) => {
    const index = reactRefCursor++;
    if (!(index in reactRefs)) {
      const box = { current: initial };
      reactRefs[index] = new Proxy(box, {
        set(target, prop, nextValue) {
          if (prop === "current" && trackingUpdater) {
            refWritesDuringUpdater += 1;
          }
          // @ts-expect-error - proxy set
          target[prop] = nextValue;
          return true;
        },
      });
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
  useLayoutEffect: (
    fn: () => void | (() => void),
    deps?: readonly unknown[],
  ) => {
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
  useTransition: () => {
    const index = reactCursor++;
    if (!(index in reactState)) {
      reactState[index] = false;
    }
    const startTransition = (fn: () => Promise<void> | void) => {
      reactState[index] = true;
      const promise = Promise.resolve()
        .then(fn)
        .finally(() => {
          reactState[index] = false;
        });
      mocks.transitionPromises.push(promise);
      return promise;
    };
    return [reactState[index], startTransition];
  },
  startTransition: (fn: () => void) => fn(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => intl.t,
}));

vi.mock("@/components/shared/workspace-mode", () => ({
  useWorkspaceMode: () => mocks.mode,
}));

vi.mock("@/features/conversations/thread-actions", () => ({
  loadEarlierRepliesAction: mocks.loadEarlierRepliesAction,
  demoLoadEarlierRepliesAction: mocks.demoLoadEarlierRepliesAction,
}));

import { useThreadPagination } from "@/features/conversations/components/use-thread-pagination";

type Row = { id: string };

function rows(...ids: number[]): Row[] {
  return ids.map((id) => ({ id: `message-${id}` }));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  resetReact();
  mocks.mode = "real";
  mocks.transitionPromises.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function anchorRef(listRef: { current: unknown }) {
  return reactRefs.find((ref) => {
    if (ref === listRef) return false;
    const value = ref.current;
    return (
      value !== null &&
      typeof value === "object" &&
      typeof (value as { scrollTop?: unknown }).scrollTop === "number" &&
      typeof (value as { scrollHeight?: unknown }).scrollHeight === "number" &&
      typeof (value as { scrollHeight?: unknown; nodeType?: unknown })
        .nodeType !== "number"
    );
  });
}

function booleanRefs() {
  return reactRefs.filter((ref) => typeof ref.current === "boolean");
}
describe("useThreadPagination", () => {
  it("does not mutate refs inside the setMessages updater on older-page success", async () => {
    const older = deferred<{
      status: "ok";
      messages: Row[];
      hasMore: boolean;
      nextCursor: string | null;
    }>();
    mocks.loadEarlierRepliesAction.mockReturnValueOnce(older.promise);

    const hook = renderHook(() =>
      useThreadPagination<Row>({
        orgSlug: "org",
        ticketId: "ticket-1",
        initialMessages: rows(11, 12, 13),
        initialHasMore: true,
        initialNextCursor: "cursor-12",
      }),
    );

    hook.result().listRef.current = {
      scrollTop: 100,
      scrollHeight: 500,
    } as unknown as HTMLUListElement;
    hook.result().captureScroll();

    hook.result().loadEarlier();
    hook.rerender(); // observe pending=true
    await vi.waitFor(() => {
      expect(mocks.loadEarlierRepliesAction).toHaveBeenCalledTimes(1);
    });

    older.resolve({
      status: "ok",
      messages: rows(1, 2, 3),
      hasMore: false,
      nextCursor: null,
    });
    await Promise.all(mocks.transitionPromises);
    hook.rerender();

    expect(refWritesDuringUpdater).toBe(0);
    expect(hook.result().messages.map((message) => message.id)).toEqual([
      "message-1",
      "message-2",
      "message-3",
      "message-11",
      "message-12",
      "message-13",
    ]);

    hook.unmount();
  });

  it("keeps a duplicate-only older page as a no-op and clears refs after pending settles", async () => {
    const older = deferred<{
      status: "ok";
      messages: Row[];
      hasMore: boolean;
      nextCursor: string | null;
    }>();
    mocks.loadEarlierRepliesAction.mockReturnValueOnce(older.promise);

    let initialMessages = rows(11, 12, 13);
    const list = {
      scrollTop: 100,
      scrollHeight: 500,
    } as unknown as HTMLUListElement;

    const hook = renderHook(() =>
      useThreadPagination<Row>({
        orgSlug: "org",
        ticketId: "ticket-1",
        initialMessages,
        initialHasMore: true,
        initialNextCursor: "cursor-12",
      }),
    );

    const messagesBefore = hook.result().messages;
    hook.result().listRef.current = list;
    hook.result().captureScroll();

    hook.result().loadEarlier();
    hook.rerender(); // observe pending=true
    await vi.waitFor(() => {
      expect(mocks.loadEarlierRepliesAction).toHaveBeenCalledTimes(1);
    });

    older.resolve({
      status: "ok",
      messages: rows(11, 12),
      hasMore: false,
      nextCursor: null,
    });
    await Promise.all(mocks.transitionPromises);
    hook.rerender(); // observe pending=false and run pending cleanup effect

    expect(hook.result().messages).toBe(messagesBefore);
    expect(hook.result().messages.map((message) => message.id)).toEqual([
      "message-11",
      "message-12",
      "message-13",
    ]);
    expect(hook.result().hasMore).toBe(false);
    expect(hook.result().error).toBeNull();
    expect(hook.result().announcement).toBe("Earlier replies loaded");
    expect(booleanRefs().every((ref) => ref.current === false)).toBe(true);
    expect(anchorRef(hook.result().listRef)).toBeUndefined();

    // Stale anchor was cleared: a later refresh merge must not adjust scroll.
    (
      list as unknown as { scrollTop: number; scrollHeight: number }
    ).scrollHeight = 640;
    initialMessages = rows(12, 13, 14);
    hook.rerender();
    hook.rerender();
    expect((list as unknown as { scrollTop: number }).scrollTop).toBe(100);
    expect(hook.result().messages.map((message) => message.id)).toEqual([
      "message-11",
      "message-12",
      "message-13",
      "message-14",
    ]);

    hook.unmount();
  });

  it("preserves a refreshed merge and scroll anchor while an older load is in flight", async () => {
    const older = deferred<{
      status: "ok";
      messages: Row[];
      hasMore: boolean;
      nextCursor: string | null;
    }>();
    mocks.loadEarlierRepliesAction.mockReturnValueOnce(older.promise);

    const list = {
      scrollTop: 100,
      scrollHeight: 500,
    } as unknown as HTMLUListElement;
    let initialMessages = rows(11, 12, 13);

    const hook = renderHook(() =>
      useThreadPagination<Row>({
        orgSlug: "org",
        ticketId: "ticket-1",
        initialMessages,
        initialHasMore: true,
        initialNextCursor: "cursor-12",
      }),
    );

    hook.result().listRef.current = list;
    hook.result().captureScroll();

    hook.result().loadEarlier();
    hook.rerender(); // observe pending=true
    await vi.waitFor(() => {
      expect(mocks.loadEarlierRepliesAction).toHaveBeenCalledTimes(1);
    });

    // Refresh lands while older-page request is in flight.
    initialMessages = rows(12, 13, 14);
    (list as unknown as { scrollHeight: number }).scrollHeight = 640;
    hook.rerender(); // effect #1 merges; state updated synchronously
    hook.rerender(); // effect #2 sees merged messages and refreshes anchor

    expect(hook.result().messages.map((message) => message.id)).toEqual([
      "message-11",
      "message-12",
      "message-13",
      "message-14",
    ]);
    expect(
      (
        anchorRef(hook.result().listRef)?.current as
          { scrollHeight: number } | undefined
      )?.scrollHeight,
    ).toBe(640);

    (list as unknown as { scrollHeight: number }).scrollHeight = 800;
    older.resolve({
      status: "ok",
      messages: rows(1, 2, 3),
      hasMore: false,
      nextCursor: null,
    });
    await Promise.all(mocks.transitionPromises);
    hook.rerender(); // apply message prepend + pending settle

    expect(hook.result().messages.map((message) => message.id)).toEqual([
      "message-1",
      "message-2",
      "message-3",
      "message-11",
      "message-12",
      "message-13",
      "message-14",
    ]);
    expect((list as unknown as { scrollTop: number }).scrollTop).toBe(260);
    expect(booleanRefs().every((ref) => ref.current === false)).toBe(true);
    expect(anchorRef(hook.result().listRef)).toBeUndefined();

    // Consumed anchor must not be reused on a later refresh merge.
    (list as unknown as { scrollHeight: number }).scrollHeight = 900;
    initialMessages = rows(12, 13, 14, 15);
    hook.rerender();
    hook.rerender();
    expect((list as unknown as { scrollTop: number }).scrollTop).toBe(260);

    hook.unmount();
  });

  it("clears captured refs and reports error when the older-page load fails", async () => {
    const older = deferred<{
      status: "error";
      notice: string;
    }>();
    mocks.loadEarlierRepliesAction.mockReturnValueOnce(older.promise);

    const list = {
      scrollTop: 100,
      scrollHeight: 500,
    } as unknown as HTMLUListElement;
    const hook = renderHook(() =>
      useThreadPagination<Row>({
        orgSlug: "org",
        ticketId: "ticket-1",
        initialMessages: rows(11, 12, 13),
        initialHasMore: true,
        initialNextCursor: "cursor-12",
      }),
    );

    hook.result().listRef.current = list;
    hook.result().captureScroll();
    hook.result().loadEarlier();
    hook.rerender();
    await vi.waitFor(() => {
      expect(mocks.loadEarlierRepliesAction).toHaveBeenCalledTimes(1);
    });

    older.resolve({ status: "error", notice: "boom" });
    await Promise.all(mocks.transitionPromises);
    hook.rerender();

    expect(hook.result().messages.map((message) => message.id)).toEqual([
      "message-11",
      "message-12",
      "message-13",
    ]);
    expect(hook.result().error).toBe("boom");
    expect(hook.result().announcement).toBe("boom");
    expect(booleanRefs().every((ref) => ref.current === false)).toBe(true);
    expect(anchorRef(hook.result().listRef)).toBeUndefined();

    // Failed load must not leave a stale anchor behind.
    const scrollTopBefore = (list as unknown as { scrollTop: number })
      .scrollTop;
    (list as unknown as { scrollHeight: number }).scrollHeight = 640;
    hook.rerender();
    expect((list as unknown as { scrollTop: number }).scrollTop).toBe(
      scrollTopBefore,
    );

    hook.unmount();
  });
});
