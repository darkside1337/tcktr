import { X509Certificate } from "node:crypto";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const REJECTED_QUERY_PARAMS = new Set(["uselibpqcompat", "host", "hostaddr"]);
const REJECTED_WORKER_HOST_PARAMS = new Set(["host", "hostaddr"]);
const CERTIFICATE_BLOCK =
  /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export type DatabaseConnectionConfig = {
  connectionString: string;
  ssl: false | { ca: string; rejectUnauthorized: true };
};

export type WorkerDatabaseConnectionConfig = {
  connectionString: string;
};

function parseConnectionUrl(connectionString: string): URL {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new DatabaseConfigError(
      "DATABASE_URL is not a valid URL; request-path database access refuses to start",
    );
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new DatabaseConfigError(
      "DATABASE_URL must use the postgres or postgresql scheme",
    );
  }

  if (!url.hostname) {
    throw new DatabaseConfigError("DATABASE_URL must include a hostname");
  }

  return url;
}

function normalizeHost(hostname: string): string {
  // WHATWG keeps IPv6 brackets in hostname, so "[::1]" must match "::1".
  return hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

function assertNoUnsafeQueryOverrides(url: URL) {
  // pg merges URL query parameters over explicit pool ssl/host options, so any
  // ssl* or host override could silently downgrade verification or bypass the
  // loopback check.
  for (const key of url.searchParams.keys()) {
    const normalizedKey = key.toLowerCase();
    if (
      normalizedKey.startsWith("ssl") ||
      REJECTED_QUERY_PARAMS.has(normalizedKey)
    ) {
      throw new DatabaseConfigError(
        `DATABASE_URL contains unsupported connection query parameter "${normalizedKey}"; configure TLS with DATABASE_SSL_CA instead`,
      );
    }
  }
}

function decodeCaCertificateBundle(rawCa: string | undefined): string {
  const value = rawCa?.trim();
  if (!value) {
    throw new DatabaseConfigError(
      "DATABASE_SSL_CA is required for non-local database connections; set it to the base64-encoded Supabase CA certificate bundle",
    );
  }

  const compact = value.replace(/\s+/g, "");
  if (compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new DatabaseConfigError(
      "DATABASE_SSL_CA must be valid base64 encoding of a PEM certificate bundle",
    );
  }

  const pem = Buffer.from(compact, "base64").toString("utf8");
  const blocks = pem.match(CERTIFICATE_BLOCK);
  if (!blocks) {
    throw new DatabaseConfigError(
      "DATABASE_SSL_CA did not decode to a PEM certificate bundle",
    );
  }

  const remainder = pem.replace(CERTIFICATE_BLOCK, "").trim();
  if (remainder) {
    throw new DatabaseConfigError(
      "DATABASE_SSL_CA contains data outside PEM certificate blocks",
    );
  }

  for (const block of blocks) {
    try {
      new X509Certificate(block);
    } catch {
      throw new DatabaseConfigError(
        "DATABASE_SSL_CA contains an invalid X.509 certificate",
      );
    }
  }

  return pem;
}

function assertNoWorkerHostRedirectOverrides(url: URL) {
  for (const key of url.searchParams.keys()) {
    const normalizedKey = key.toLowerCase();
    if (REJECTED_WORKER_HOST_PARAMS.has(normalizedKey)) {
      throw new DatabaseConfigError(
        `DATABASE_URL contains unsupported host override query parameter "${normalizedKey}"; the Worker connection host must come from the configured endpoint`,
      );
    }
  }
}

// Hyperdrive owns origin TLS/CA and pooling. Keep its binding connection
// string intact (including sslmode etc.) and let pg parse it; only host
// redirects are rejected so the URL hostname stays authoritative.
export function buildWorkerDatabaseConnectionConfig(
  connectionString: string,
): WorkerDatabaseConnectionConfig {
  const url = parseConnectionUrl(connectionString);
  assertNoWorkerHostRedirectOverrides(url);
  return { connectionString };
}

export function buildDatabaseConnectionConfig(
  connectionString: string,
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConnectionConfig {
  const url = parseConnectionUrl(connectionString);
  assertNoUnsafeQueryOverrides(url);

  const host = normalizeHost(url.hostname);
  if (LOCAL_HOSTS.has(host)) {
    return { connectionString, ssl: false };
  }

  return {
    connectionString,
    ssl: {
      ca: decodeCaCertificateBundle(env.DATABASE_SSL_CA),
      rejectUnauthorized: true,
    },
  };
}
