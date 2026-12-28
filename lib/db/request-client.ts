import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import {
  buildWorkerDatabaseConnectionConfig,
  DatabaseConfigError,
} from "./connection-config";
import {
  DATABASE_CONNECTION_TIMEOUT_MS,
  DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS,
  DATABASE_STATEMENT_TIMEOUT_MS,
} from "./timeouts";

export function isWorkersRuntime(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

export type WorkerDatabaseRequestHandle = {
  runTransaction<T>(run: (db: NodePgDatabase) => Promise<T>): Promise<T>;
};

type RequestPhase = "open" | "closing" | "closed";

type RequestScope = WorkerDatabaseRequestHandle & {
  connectionString: string;
  phase: RequestPhase;
  client?: pg.Client;
  database?: NodePgDatabase;
  queue: Promise<void>;
  clientEnded: boolean;
  dead: boolean;
};

const requestStorage = new AsyncLocalStorage<RequestScope>();

function scopeClosedError(): Error {
  return new Error(
    "Database request scope is closed; late database access after the request returned is not allowed",
  );
}

export function getWorkerDatabaseRequest():
  WorkerDatabaseRequestHandle | undefined {
  return requestStorage.getStore();
}

async function endClientOnce(
  scope: RequestScope,
  ignoreError = false,
): Promise<void> {
  if (!scope.client || scope.clientEnded) return;
  scope.clientEnded = true;
  try {
    await scope.client.end();
  } catch (error) {
    if (!ignoreError) throw error;
  }
}

async function ensureDatabase(scope: RequestScope): Promise<NodePgDatabase> {
  if (scope.dead) {
    throw new Error(
      "Database client for this request is no longer usable after a connection failure",
    );
  }
  if (scope.database) return scope.database;

  const client = new pg.Client({
    ...buildWorkerDatabaseConnectionConfig(scope.connectionString),
    application_name: "tcktr",
    connectionTimeoutMillis: DATABASE_CONNECTION_TIMEOUT_MS,
    statement_timeout: DATABASE_STATEMENT_TIMEOUT_MS,
    idle_in_transaction_session_timeout:
      DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS,
  });
  scope.client = client;
  if (typeof client.on === "function") {
    client.on("error", () => {
      scope.dead = true;
    });
  }

  try {
    await client.connect();
  } catch (error) {
    scope.dead = true;
    await endClientOnce(scope, true);
    throw error;
  }

  const database = drizzle({ client });
  scope.database = database;
  return database;
}

function createRequestScope(connectionString: string): RequestScope {
  const scope: RequestScope = {
    connectionString,
    phase: "open",
    queue: Promise.resolve(),
    clientEnded: false,
    dead: false,
    runTransaction<T>(run: (db: NodePgDatabase) => Promise<T>): Promise<T> {
      if (scope.phase !== "open") {
        return Promise.reject(scopeClosedError());
      }
      const task = scope.queue.then(async () => {
        if (scope.phase !== "open") {
          throw scopeClosedError();
        }
        const database = await ensureDatabase(scope);
        return run(database);
      });
      // Keep the chain settled so one failed transaction does not block the next.
      scope.queue = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },
  };
  return scope;
}

// One lazy pg.Client per request, owned by Hyperdrive's pool at the origin.
// All transactions on it are serialized, committed/rolled back, and the client
// is ended before the handler resolves; a closed scope rejects late work.
export async function withWorkerDatabaseRequest<T>(
  connectionString: string | undefined,
  fn: () => Promise<T> | T,
): Promise<T> {
  if (typeof connectionString !== "string" || connectionString.trim() === "") {
    throw new DatabaseConfigError(
      "Worker database connection string is not set; request-path database access cannot run",
    );
  }
  const config = buildWorkerDatabaseConnectionConfig(connectionString);
  const scope = createRequestScope(config.connectionString);

  return requestStorage.run(scope, async () => {
    let result: T | undefined;
    let handlerError: unknown;
    let failed = false;
    try {
      result = await fn();
    } catch (error) {
      failed = true;
      handlerError = error;
    }

    let finalized = false;
    const finalize = async (): Promise<unknown> => {
      if (finalized) return undefined;
      finalized = true;
      scope.phase = "closing";
      await scope.queue;
      scope.phase = "closed";
      try {
        await endClientOnce(scope);
      } catch (error) {
        return error;
      }
      return undefined;
    };

    if (failed) {
      const cleanupError = await finalize();
      throw handlerError ?? cleanupError;
    }

    const originalBody = result instanceof Response ? result.body : null;
    if (result instanceof Response && originalBody) {
      const original = result;
      const reader = originalBody.getReader();
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const { done, value } = await reader.read();
            if (done) {
              const cleanupError = await finalize();
              if (cleanupError !== undefined) {
                controller.error(cleanupError);
              } else {
                controller.close();
              }
              return;
            }
            controller.enqueue(value);
          } catch (error) {
            await finalize();
            controller.error(error);
          }
        },
        async cancel(reason) {
          await reader.cancel(reason).catch(() => undefined);
          await finalize();
        },
      });
      return new Response(stream, {
        status: original.status,
        statusText: original.statusText,
        headers: original.headers,
      }) as T;
    }

    const cleanupError = await finalize();
    if (cleanupError !== undefined) {
      throw cleanupError;
    }
    return result as T;
  });
}
