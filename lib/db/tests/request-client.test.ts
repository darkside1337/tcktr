import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pgState = vi.hoisted(() => {
  type FakeClient = {
    config: Record<string, unknown>;
    events: string[];
    connected: boolean;
    ended: boolean;
    connectCalls: number;
    queryCalls: number;
  };
  type QueryResult = {
    rows: unknown[];
    command: string;
    rowCount: number;
    oid: number;
    fields: unknown[];
  };
  const state: {
    clients: FakeClient[];
    poolConstructed: number;
    connectImpl: (client: FakeClient) => Promise<void>;
    endImpl: (client: FakeClient) => Promise<void>;
    queryImpl: (
      client: FakeClient,
      text: string,
      params?: unknown[],
    ) => Promise<QueryResult>;
  } = {
    clients: [],
    poolConstructed: 0,
    connectImpl: async () => undefined,
    endImpl: async () => undefined,
    queryImpl: async () => ({
      rows: [],
      command: "",
      rowCount: 0,
      oid: 0,
      fields: [],
    }),
  };
  return state;
});

vi.mock("pg", () => {
  class Pool {
    constructor() {
      pgState.poolConstructed += 1;
    }
  }

  class Client {
    config: Record<string, unknown>;
    events: string[] = [];
    connected = false;
    ended = false;
    connectCalls = 0;
    queryCalls = 0;

    constructor(config: Record<string, unknown>) {
      this.config = config;
      pgState.clients.push(this);
    }

    async connect() {
      this.connectCalls += 1;
      this.events.push("connect");
      await pgState.connectImpl(this);
      this.connected = true;
    }

    async end() {
      this.events.push("end");
      await pgState.endImpl(this);
      this.ended = true;
    }

    async query(first: string | { text?: string }, second?: unknown[]) {
      this.queryCalls += 1;
      const text = typeof first === "string" ? first : (first.text ?? "");
      const normalized = text.replace(/\s+/g, " ").trim();
      this.events.push(normalized);
      return pgState.queryImpl(this, normalized, second);
    }

    on() {
      return this;
    }

    off() {
      return this;
    }
  }

  return {
    default: {
      Client,
      Pool,
      types: { getTypeParser: () => (value: unknown) => value },
    },
  };
});

import { getDb, getPool } from "@/lib/db/client";
import { DatabaseConfigError } from "@/lib/db/connection-config";
import {
  getWorkerDatabaseRequest,
  isWorkersRuntime,
  withWorkerDatabaseRequest,
} from "@/lib/db/request-client";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import { claimsFor } from "@/tests/support/attachments";

const CONNECTION_A =
  "postgresql://tcktr_login:pw@hyperdrive-a.example.com:5432/postgres?sslmode=require";
const CONNECTION_B =
  "postgresql://tcktr_login:pw@hyperdrive-b.example.com:5432/postgres";

function emptyResult() {
  return {
    rows: [] as unknown[],
    command: "",
    rowCount: 0,
    oid: 0,
    fields: [] as unknown[],
  };
}

function errorChainMessages(error: unknown): string {
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current; depth += 1) {
    if (current instanceof Error) {
      messages.push(current.message);
      current = current.cause;
    } else if (typeof current === "object") {
      const message = (current as { message?: unknown }).message;
      if (typeof message === "string") {
        messages.push(message);
      }
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return messages.join(" | ");
}

async function captureFailure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected promise to reject");
}

describe("withWorkerDatabaseRequest", () => {
  beforeEach(() => {
    pgState.clients.length = 0;
    pgState.poolConstructed = 0;
    pgState.connectImpl = async () => undefined;
    pgState.endImpl = async () => undefined;
    pgState.queryImpl = async () => emptyResult();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates no client when the handler does not touch the database", async () => {
    const result = await withWorkerDatabaseRequest(CONNECTION_A, () => "ok");

    expect(result).toBe("ok");
    expect(pgState.clients).toHaveLength(0);
    expect(pgState.poolConstructed).toBe(0);
  });

  it("isolates overlapping requests with distinct lazy clients and no Node pool", async () => {
    let releaseA!: () => void;
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    let markAStarted!: () => void;
    const aStarted = new Promise<void>((resolve) => {
      markAStarted = resolve;
    });
    pgState.queryImpl = async (_client, text) => {
      if (text === "select 'a'") {
        markAStarted();
        await gateA;
      }
      return emptyResult();
    };

    const requestA = withWorkerDatabaseRequest(CONNECTION_A, () =>
      withUserTransaction(claimsFor("a"), (tx) => tx.execute(sql`select 'a'`)),
    );
    await aStarted;
    const requestB = withWorkerDatabaseRequest(CONNECTION_B, () =>
      withUserTransaction(claimsFor("b"), (tx) => tx.execute(sql`select 'b'`)),
    );

    await requestB;

    expect(pgState.clients).toHaveLength(2);
    const clientA = pgState.clients.find(
      (client) => client.config.connectionString === CONNECTION_A,
    );
    const clientB = pgState.clients.find(
      (client) => client.config.connectionString === CONNECTION_B,
    );
    expect(clientA).toBeDefined();
    expect(clientB).toBeDefined();
    expect(clientA?.ended).toBe(false);
    expect(clientB?.ended).toBe(true);
    expect(clientA?.events).toContain("select 'a'");
    expect(clientA?.events).not.toContain("select 'b'");
    expect(clientB?.events).toContain("select 'b'");
    expect(clientB?.events).not.toContain("select 'a'");

    releaseA();
    await requestA;

    expect(clientA?.ended).toBe(true);
    expect(pgState.poolConstructed).toBe(0);
    expect(pgState.clients.filter((client) => client.ended)).toHaveLength(2);
  });

  it("uses a fresh client for each sequential request", async () => {
    await withWorkerDatabaseRequest(CONNECTION_A, () =>
      withUserTransaction(claimsFor("a"), (tx) =>
        tx.execute(sql`select 'first'`),
      ),
    );
    await withWorkerDatabaseRequest(CONNECTION_A, () =>
      withUserTransaction(claimsFor("b"), (tx) =>
        tx.execute(sql`select 'second'`),
      ),
    );

    expect(pgState.clients).toHaveLength(2);
    expect(pgState.clients[0]).not.toBe(pgState.clients[1]);
    expect(pgState.clients[0]?.events).toContain("select 'first'");
    expect(pgState.clients[0]?.events).not.toContain("select 'second'");
    expect(pgState.clients[1]?.events).toContain("select 'second'");
    expect(pgState.clients[1]?.events).not.toContain("select 'first'");
    expect(pgState.clients.every((client) => client.ended)).toBe(true);
  });

  it("commits and ends the client before resolving, preserving the handler result", async () => {
    const outcome = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      await withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'work'`),
      );
      return "handler-result";
    });

    expect(outcome).toBe("handler-result");
    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    expect(client?.events[0]).toBe("connect");
    expect(client?.events[1]).toBe("begin");
    expect(client?.events[2]).toMatch(/^select set_config/);
    expect(client?.events[3]).toBe("select 'work'");
    expect(client?.events[4]).toBe("commit");
    expect(client?.events[5]).toBe("end");
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);
    expect(client?.ended).toBe(true);
  });

  it("rolls back and ends the client before propagating a callback error", async () => {
    const handlerError = new Error("callback boom");

    await expect(
      withWorkerDatabaseRequest(CONNECTION_A, () =>
        withUserTransaction(claimsFor("owner"), async (tx) => {
          await tx.execute(sql`select 'work'`);
          throw handlerError;
        }),
      ),
    ).rejects.toBe(handlerError);

    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    expect(client?.events).toContain("rollback");
    expect(client?.events).not.toContain("commit");
    expect(client?.events.indexOf("rollback")).toBeLessThan(
      client?.events.indexOf("end") ?? -1,
    );
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);
    expect(client?.ended).toBe(true);
  });

  it("preserves the handler error when cleanup also fails", async () => {
    pgState.endImpl = async () => {
      throw new Error("end failed");
    };
    const handlerError = new Error("handler failed");

    await expect(
      withWorkerDatabaseRequest(CONNECTION_A, async () => {
        await withUserTransaction(claimsFor("owner"), (tx) =>
          tx.execute(sql`select 'work'`),
        );
        throw handlerError;
      }),
    ).rejects.toBe(handlerError);
  });

  it("propagates a cleanup error when the handler succeeded", async () => {
    pgState.endImpl = async () => {
      throw new Error("end failed");
    };

    await expect(
      withWorkerDatabaseRequest(CONNECTION_A, () =>
        withUserTransaction(claimsFor("owner"), (tx) =>
          tx.execute(sql`select 'work'`),
        ),
      ),
    ).rejects.toThrow("end failed");
  });

  it("rolls back a failed transaction and reuses the same client for the next one", async () => {
    const outcome = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      await expect(
        withUserTransaction(claimsFor("owner"), async (tx) => {
          await tx.execute(sql`select 'fail'`);
          throw new Error("first failed");
        }),
      ).rejects.toThrow("first failed");

      return withUserTransaction(claimsFor("staff"), (tx) =>
        tx.execute(sql`select 'second'`),
      );
    });

    expect(outcome).toBeDefined();
    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    expect(client?.events).toEqual([
      "connect",
      "begin",
      expect.stringMatching(/^select set_config/),
      "select 'fail'",
      "rollback",
      "begin",
      expect.stringMatching(/^select set_config/),
      "select 'second'",
      "commit",
      "end",
    ]);
  });

  it("serializes concurrent transactions onto one client with no overlapping BEGIN", async () => {
    pgState.queryImpl = async (_client, text) => {
      if (text === "select 'slow-a'" || text === "select 'slow-b'") {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return emptyResult();
    };

    const results = await withWorkerDatabaseRequest(CONNECTION_A, async () =>
      Promise.all([
        withUserTransaction(claimsFor("a"), (tx) =>
          tx.execute(sql`select 'slow-a'`),
        ),
        withUserTransaction(claimsFor("b"), (tx) =>
          tx.execute(sql`select 'slow-b'`),
        ),
      ]),
    );

    expect(results).toHaveLength(2);
    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    const transactionControl = client?.events.filter((event) =>
      ["begin", "commit", "rollback"].includes(event),
    );
    expect(transactionControl).toEqual(["begin", "commit", "begin", "commit"]);

    const events = client?.events ?? [];
    const firstBegin = events.indexOf("begin");
    const firstCommit = events.indexOf("commit");
    const secondBegin = events.indexOf("begin", firstBegin + 1);
    const secondCommit = events.indexOf("commit", firstCommit + 1);
    expect(firstBegin).toBeGreaterThanOrEqual(0);
    expect(firstCommit).toBeGreaterThan(firstBegin);
    expect(secondBegin).toBeGreaterThan(firstCommit);
    expect(secondCommit).toBeGreaterThan(secondBegin);
    expect(events.indexOf("select 'slow-b'")).toBeGreaterThan(firstCommit);
    expect(events.filter((event) => event === "end")).toHaveLength(1);
  });

  it("configures the Worker client timeouts and preserves the Hyperdrive connection string", async () => {
    await withWorkerDatabaseRequest(CONNECTION_A, () =>
      withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'work'`),
      ),
    );

    const [client] = pgState.clients;
    expect(client?.config).toMatchObject({
      connectionString: CONNECTION_A,
      application_name: "tcktr",
      connectionTimeoutMillis: 10_000,
      statement_timeout: 10_000,
      idle_in_transaction_session_timeout: 10_000,
    });
    expect(client?.config).not.toHaveProperty("ssl");
  });

  it("enforces the statement and idle timeouts transaction-locally for pooled connections", async () => {
    await withWorkerDatabaseRequest(CONNECTION_A, () =>
      withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'work'`),
      ),
    );

    const [client] = pgState.clients;
    const identityEvent = client?.events.find((event) =>
      event.startsWith("select set_config"),
    );
    expect(identityEvent).toContain("set_config('statement_timeout', $");
    expect(identityEvent).toContain(
      "set_config('idle_in_transaction_session_timeout', $",
    );
  });

  it("marks the scope dead after a connect failure and never reconnects", async () => {
    pgState.connectImpl = async () => {
      throw new Error("connect refused");
    };

    const outcome = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      const first = await captureFailure(
        withUserTransaction(claimsFor("a"), (tx) =>
          tx.execute(sql`select 'never'`),
        ),
      );
      const second = await captureFailure(
        withUserTransaction(claimsFor("b"), (tx) =>
          tx.execute(sql`select 'never-again'`),
        ),
      );
      return {
        first: errorChainMessages(first),
        second: errorChainMessages(second),
      };
    });

    expect(outcome.first).toContain("connect refused");
    expect(outcome.second).toMatch(/closed|dead|no longer usable|Worker/i);
    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    expect(client?.connectCalls).toBe(1);
    expect(client?.queryCalls).toBe(0);
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);
  });

  it.each([
    [
      "statement timeout",
      "canceling statement due to statement timeout",
      "select 'timeout'",
    ],
    [
      "cancelled query",
      "canceling statement due to user request",
      "select 'canceled'",
    ],
  ])(
    "propagates a %s, rolls back and ends the client",
    async (_label, message, sqlText) => {
      pgState.queryImpl = async (_client, text) => {
        if (text === sqlText) {
          const error = new Error(message);
          Object.assign(error, { code: "57014" });
          throw error;
        }
        return emptyResult();
      };

      const failure = await captureFailure(
        withWorkerDatabaseRequest(CONNECTION_A, () =>
          withUserTransaction(claimsFor("owner"), (tx) =>
            tx.execute(sql.raw(sqlText)),
          ),
        ),
      );

      expect(errorChainMessages(failure)).toContain(message);
      expect(pgState.clients).toHaveLength(1);
      const [client] = pgState.clients;
      expect(client?.events).toContain("rollback");
      expect(client?.events).not.toContain("commit");
      expect(client?.events.indexOf("rollback")).toBeLessThan(
        client?.events.indexOf("end") ?? -1,
      );
      expect(client?.events.filter((event) => event === "end")).toHaveLength(1);
      expect(client?.ended).toBe(true);
    },
  );

  it.each([
    ["undefined", undefined],
    ["empty", ""],
    ["whitespace-only", "   "],
    ["malformed", "not a url"],
    ["non-postgres protocol", "mysql://user:super-secret-password@host/db"],
    ["missing host", "postgresql:///postgres"],
  ])(
    "rejects a %s connection string before running the handler",
    async (_label, connectionString) => {
      const handler = vi.fn(async () => "never");

      await expect(
        withWorkerDatabaseRequest(connectionString, handler),
      ).rejects.toBeInstanceOf(DatabaseConfigError);

      expect(handler).not.toHaveBeenCalled();
      expect(pgState.clients).toHaveLength(0);
    },
  );

  it("rejects late database work after the request scope closes", async () => {
    let late!: Promise<unknown>;
    const outcome = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      await withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'early'`),
      );
      late = new Promise((resolve, reject) => {
        setTimeout(() => {
          withUserTransaction(claimsFor("owner"), (tx) =>
            tx.execute(sql`select 'late'`),
          ).then(resolve, reject);
        }, 5);
      });
      late.catch(() => undefined);
      return "handler-result";
    });

    expect(outcome).toBe("handler-result");
    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    expect(client?.ended).toBe(true);
    expect(client?.events).not.toContain("select 'late'");

    const lateError = await captureFailure(late);
    expect(errorChainMessages(lateError)).toMatch(
      /closed|late|already finished|request/i,
    );
    expect(client?.queryCalls).toBe(
      client?.events.filter((event) => event !== "connect" && event !== "end")
        .length,
    );
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);
  });

  it("keeps the scope open for streamed Response bodies and closes it after completion", async () => {
    const encoder = new TextEncoder();
    let releaseBody!: () => void;
    const bodyGate = new Promise<void>((resolve) => {
      releaseBody = resolve;
    });
    let handle: ReturnType<typeof getWorkerDatabaseRequest>;

    const response = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      handle = getWorkerDatabaseRequest();
      await withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'before-stream'`),
      );
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await bodyGate;
          await withUserTransaction(claimsFor("owner"), (tx) =>
            tx.execute(sql`select 'streamed'`),
          );
          controller.enqueue(encoder.encode("streamed-body"));
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    });

    expect(response.status).toBe(200);
    expect(pgState.clients).toHaveLength(1);
    const [client] = pgState.clients;
    expect(client?.ended).toBe(false);

    releaseBody();
    expect(await response.text()).toBe("streamed-body");
    expect(client?.events).toContain("select 'streamed'");
    expect(client?.ended).toBe(true);
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);

    const lateError = await captureFailure(
      handle!.runTransaction(() => Promise.resolve("never")),
    );
    expect(errorChainMessages(lateError)).toMatch(
      /closed|late|already finished|request/i,
    );
  });

  it("finalizes a streamed Response scope once when the body is cancelled", async () => {
    let handle: ReturnType<typeof getWorkerDatabaseRequest>;
    let sourceCancelled = false;
    const response = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      handle = getWorkerDatabaseRequest();
      await withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'before-stream'`),
      );
      const body = new ReadableStream<Uint8Array>({
        pull() {
          return new Promise(() => undefined);
        },
        cancel() {
          sourceCancelled = true;
        },
      });
      return new Response(body, { status: 200 });
    });

    const [client] = pgState.clients;
    expect(client?.ended).toBe(false);

    await response.body?.cancel("client went away");

    expect(sourceCancelled).toBe(true);
    expect(client?.ended).toBe(true);
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);

    const lateError = await captureFailure(
      handle!.runTransaction(() => Promise.resolve("never")),
    );
    expect(errorChainMessages(lateError)).toMatch(
      /closed|late|already finished|request/i,
    );
  });

  it("finalizes before returning a Response with no body", async () => {
    const response = await withWorkerDatabaseRequest(CONNECTION_A, async () => {
      await withUserTransaction(claimsFor("owner"), (tx) =>
        tx.execute(sql`select 'no-body'`),
      );
      return new Response(null, { status: 204 });
    });

    expect(response.status).toBe(204);
    const [client] = pgState.clients;
    expect(client?.ended).toBe(true);
    expect(client?.events.filter((event) => event === "end")).toHaveLength(1);
  });

  it("fails closed under the Worker runtime outside a request scope and refuses the Node pool", async () => {
    expect(isWorkersRuntime()).toBe(false);
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    expect(isWorkersRuntime()).toBe(true);

    const callback = vi.fn(async () => "never");
    await expect(
      withUserTransaction(claimsFor("owner"), callback),
    ).rejects.toMatchObject({
      message: expect.stringMatching(
        /Worker|request scope|withWorkerDatabaseRequest/i,
      ),
    });
    expect(callback).not.toHaveBeenCalled();
    expect(() => getPool()).toThrow(
      /Worker|request scope|withWorkerDatabaseRequest/i,
    );
    expect(() => getDb()).toThrow(
      /Worker|request scope|withWorkerDatabaseRequest/i,
    );
    expect(pgState.clients).toHaveLength(0);
    expect(pgState.poolConstructed).toBe(0);
  });
});
