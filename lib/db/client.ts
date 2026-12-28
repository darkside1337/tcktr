import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { logError } from "@/lib/observability/logger";
import { buildDatabaseConnectionConfig } from "./connection-config";
import {
  DATABASE_CONNECTION_TIMEOUT_MS,
  DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS,
  DATABASE_STATEMENT_TIMEOUT_MS,
} from "./timeouts";

// Request-path access always goes through the restricted login role. The pool
// is created lazily so importing this module has no environment side effect.

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set; request-path database access cannot run`,
    );
  }
  return value;
}

export function isTestEnvironment(): boolean {
  return process.env.NODE_ENV === "test" || process.env.VITEST === "true";
}

type TestPoolConfig = {
  max: number;
  applicationName: string;
};

let pool: pg.Pool | undefined;
let database: NodePgDatabase | undefined;
let testPoolConfig: TestPoolConfig | undefined;

export function configureTestPool(config: TestPoolConfig): void {
  if (!isTestEnvironment()) {
    throw new Error("configureTestPool is test-only");
  }
  if (pool) {
    throw new Error(
      "configureTestPool must be called before the pool is created",
    );
  }
  testPoolConfig = config;
}

export function resetTestPoolConfig(): void {
  if (!isTestEnvironment()) {
    throw new Error("resetTestPoolConfig is test-only");
  }
  testPoolConfig = undefined;
  pool = undefined;
  database = undefined;
}

export function getPool(): pg.Pool {
  if (!pool) {
    const created = new pg.Pool({
      ...buildDatabaseConnectionConfig(requiredEnv("DATABASE_URL")),
      // One connection per pool in tests makes identity leakage between
      // sequential transactions visible instead of hiding behind parallelism.
      max: testPoolConfig?.max ?? (isTestEnvironment() ? 1 : 3),
      application_name: testPoolConfig?.applicationName ?? "tcktr",
      connectionTimeoutMillis: DATABASE_CONNECTION_TIMEOUT_MS,
      statement_timeout: DATABASE_STATEMENT_TIMEOUT_MS,
      idle_in_transaction_session_timeout:
        DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS,
    });
    // Idle connections can be terminated by the pooler or network; without a
    // listener the pool's EventEmitter error would crash the process.
    created.on("error", (error) => {
      void logError("db.pool.idle_error", error).catch(() => {});
    });
    pool = created;
  }
  return pool;
}

export function getDb(): NodePgDatabase {
  database ??= drizzle({ client: getPool() });
  return database;
}
