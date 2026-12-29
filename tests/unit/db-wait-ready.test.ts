import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const childProcess = vi.hoisted(() => ({ spawnSync: vi.fn() }));
vi.mock("node:child_process", () => childProcess);

const statusLines = [
  'API_URL="http://127.0.0.1:54321"',
  'PUBLISHABLE_KEY="sb_publishable_test"',
  'MAILPIT_URL="http://127.0.0.1:54324"',
].join("\n");

const containerNames = [
  "supabase_db_test",
  "supabase_auth_test",
  "supabase_storage_test",
  "supabase_realtime_test",
  "supabase_inbucket_test",
  "supabase_rest_test",
  "supabase_kong_test",
].join("\n");

beforeEach(() => {
  vi.clearAllMocks();
  childProcess.spawnSync.mockImplementation(
    (_command: string, args: string[]) => {
      if (args[0] === "exec" && args[1] === "supabase") {
        return { status: 0, stdout: statusLines, stderr: "" };
      }
      if (args[0] === "ps") {
        return { status: 0, stdout: containerNames, stderr: "" };
      }
      if (args[0] === "inspect") {
        return { status: 0, stdout: "healthy", stderr: "" };
      }
      if (args[0] === "exec" && args[2] === "pg_isready") {
        return { status: 0, stdout: "accepting connections", stderr: "" };
      }
      return { status: 1, stdout: "", stderr: `unexpected ${args.join(" ")}` };
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("db:wait-ready HTTP health timeout", () => {
  it("aborts a stalled health request and exits within the readiness deadline", async () => {
    vi.useFakeTimers();
    let pendingReject: ((error: Error) => void) | null = null;
    let notifyStalled = () => {};
    const stalled = new Promise<void>((resolve) => {
      notifyStalled = resolve;
    });
    const fetchMock = vi.fn((input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/info")) {
        notifyStalled();
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          const abort = () => {
            pendingReject = null;
            reject(new Error("aborted"));
          };
          if (signal?.aborted) {
            abort();
          } else {
            signal?.addEventListener("abort", abort, { once: true });
            pendingReject = reject;
          }
        });
      }
      return Promise.resolve(
        new Response(
          url.endsWith("/storage/v1/health")
            ? JSON.stringify({ healthy: true })
            : "ok",
          { status: 200 },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((
      code?: number,
    ) => {
      throw new Error(`process.exit:${code}`);
    }) as never);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    let loadPromise: Promise<unknown> | undefined;
    try {
      loadPromise = import("@/scripts/db/wait-ready.mts");
      loadPromise.catch(() => undefined);
      await stalled;
      await vi.advanceTimersByTimeAsync(65_000);

      expect(exitSpy).toHaveBeenCalledWith(1);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining("services were not ready within 60s"),
      );
    } finally {
      if (pendingReject) {
        const reject = pendingReject as (error: Error) => void;
        pendingReject = null;
        reject(new Error("test cleanup"));
      }
      await vi.advanceTimersByTimeAsync(65_000);
      await loadPromise?.catch(() => undefined);
      vi.useRealTimers();
    }
  });
});
