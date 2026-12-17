import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { buildDatabaseConnectionConfig } from "./connection-config";

// Request-path access always goes through the restricted login role. The pool
// is created lazily so importing this module has no environment side effect.
const CONNECTION_TIMEOUT_MS = 10_000;
const STATEMENT_TIMEOUT_MS = 10_000;
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 10_000;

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

let pool: pg.Pool | undefined;
let database: NodePgDatabase | undefined;

export function getPool(): pg.Pool {
  pool ??= new pg.Pool({
    ...buildDatabaseConnectionConfig(requiredEnv("DATABASE_URL")),
    // One connection per pool in tests makes identity leakage between
    // sequential transactions visible instead of hiding behind parallelism.
    max: isTestEnvironment() ? 1 : 3,
    application_name: "tcktr",
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
  });
  return pool;
}

export function getDb(): NodePgDatabase {
  database ??= drizzle({ client: getPool() });
  return database;
}
