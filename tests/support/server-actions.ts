import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

export type ServerReference = { filename?: string; exportedName?: string };
export type ServerReferenceManifest = {
  node: Record<string, ServerReference>;
};

export type ManifestStat = { mtimeMs: number; size: number };

export type ReadServerActionManifestOptions = {
  manifestPath?: string;
  retries?: number;
  readFile?: (path: string) => string;
  statFile?: (path: string) => ManifestStat;
};

export type ResolveServerActionIdsOptions = ReadServerActionManifestOptions & {
  require?: "all" | "any";
};

// `next dev` writes under <distDir>/dev/server and `next build` under
// <distDir>/server. The e2e suite runs a production build in .next-prod, so the
// default must follow NEXT_DIST_DIR instead of assuming the dev layout.
export function defaultServerActionsManifestPath(): string {
  const distDir = process.env.NEXT_DIST_DIR ?? ".next";
  const dev = join(
    process.cwd(),
    distDir,
    "dev/server/server-reference-manifest.json",
  );
  if (existsSync(dev)) return dev;
  return join(process.cwd(), distDir, "server/server-reference-manifest.json");
}

const DEFAULT_RETRIES = 3;

type ManifestCacheEntry = {
  mtimeMs: number;
  size: number;
  manifest: ServerReferenceManifest;
};

const manifestCache = new Map<string, ManifestCacheEntry>();

function defaultReadFile(path: string): string {
  return readFileSync(path, "utf8");
}

function defaultStatFile(path: string): ManifestStat {
  const stat = statSync(path);
  return { mtimeMs: stat.mtimeMs, size: stat.size };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function manifestShapeError(manifestPath: string): Error {
  return new Error(
    `Invalid server-reference manifest shape at ${manifestPath}: expected a JSON object with a "node" object.`,
  );
}

function parseManifest(
  raw: string,
  manifestPath: string,
): ServerReferenceManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Malformed JSON in server-reference manifest at ${manifestPath}: ${message}`,
    );
  }
  if (!isRecord(parsed) || !isRecord(parsed.node)) {
    throw manifestShapeError(manifestPath);
  }
  return parsed as ServerReferenceManifest;
}

function isMissingFileError(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

function readManifestOnce(
  manifestPath: string,
  readFile: (path: string) => string,
): ServerReferenceManifest {
  let raw: string;
  try {
    raw = readFile(manifestPath);
  } catch (error) {
    if (isMissingFileError(error)) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Server-reference manifest not found at ${manifestPath}; start the app (\`next dev\` or the e2e production build) and let the route compile. (${message})`,
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not read server-reference manifest at ${manifestPath}: ${message}`,
    );
  }
  return parseManifest(raw, manifestPath);
}

export function readServerActionManifest(
  options: ReadServerActionManifestOptions = {},
): ServerReferenceManifest {
  const manifestPath =
    options.manifestPath ?? defaultServerActionsManifestPath();
  const retries = Math.max(1, options.retries ?? DEFAULT_RETRIES);
  const readFile = options.readFile ?? defaultReadFile;

  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      return readManifestOnce(manifestPath, readFile);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      // Missing file is actionable and not a partial/torn write case.
      if (isMissingFileError(error) || /not found/.test(err.message)) {
        throw err;
      }
      lastError = err;
      // Bounded retry only for parse/shape/read anomalies (partial/torn writes).
      if (attempt === retries) {
        break;
      }
    }
  }

  const detail = lastError ? ` Last error: ${lastError.message}` : "";
  throw new Error(
    `Server-reference manifest at ${manifestPath} appears partial, torn, or incomplete after ${retries} attempts.${detail}`,
  );
}

function readManifestCached(
  options: ReadServerActionManifestOptions = {},
): ServerReferenceManifest {
  const manifestPath =
    options.manifestPath ?? defaultServerActionsManifestPath();
  const statFile = options.statFile ?? defaultStatFile;
  // When readFile is injected without statFile we can't validate a stable cache key.
  if (options.readFile && !options.statFile) {
    return readServerActionManifest(options);
  }

  let before: ManifestStat | undefined;
  try {
    before = statFile(manifestPath);
    const cached = manifestCache.get(manifestPath);
    if (
      cached &&
      cached.mtimeMs === before.mtimeMs &&
      cached.size === before.size
    ) {
      return cached.manifest;
    }
  } catch {
    // Fall through to a full read which will produce an actionable error.
  }

  const manifest = readServerActionManifest(options);

  try {
    const after = statFile(manifestPath);
    if (
      before &&
      before.mtimeMs === after.mtimeMs &&
      before.size === after.size
    ) {
      manifestCache.set(manifestPath, {
        mtimeMs: before.mtimeMs,
        size: before.size,
        manifest,
      });
    }
  } catch {
    // Cache is best-effort; a missing stat should not mask a good read.
  }

  return manifest;
}

export function resolveServerActionIds(
  actionKeys: readonly string[],
  options: ResolveServerActionIdsOptions = {},
): Set<string> {
  const manifestPath =
    options.manifestPath ?? defaultServerActionsManifestPath();
  const requireMode = options.require ?? "all";
  const manifest = readManifestCached(options);

  const ids = new Set<string>();
  const missing: string[] = [];
  const wanted = new Set(actionKeys);

  for (const [id, reference] of Object.entries(manifest.node)) {
    const key = `${reference.filename ?? ""}#${reference.exportedName ?? ""}`;
    if (wanted.has(key)) {
      ids.add(id);
    }
  }

  for (const key of actionKeys) {
    const found = Object.values(manifest.node).some(
      (reference) =>
        `${reference.filename ?? ""}#${reference.exportedName ?? ""}` === key,
    );
    if (!found) {
      missing.push(key);
    }
  }

  if (requireMode === "all" && missing.length > 0) {
    throw new Error(
      `Missing server action(s) in ${manifestPath}: ${missing.join(", ")}. The manifest may be stale or the route not yet compiled.`,
    );
  }

  if (requireMode === "any" && ids.size === 0) {
    throw new Error(
      `No server action ids resolved from ${manifestPath}; expected one of ${actionKeys.join(", ")}. The manifest may be stale or the route not yet compiled.`,
    );
  }

  return ids;
}

// Positive allowlist of the Server Actions that mutate a ticket. Everything
// else (notably the notification bell's read-only refresh and mark-read
// mutations) is not a ticket write and must never be counted.
const TICKET_WRITE_ACTIONS = new Set([
  "features/tickets/actions.ts#createTicketAction",
  "features/tickets/actions.ts#assignTicketAction",
  "features/tickets/actions.ts#updateTicketAction",
  "features/conversations/actions.ts#replyAction",
]);

// Records the URL of every allowlisted ticket-write Server Action POST so
// "commits once" and "Escape writes nothing" stay exact counts.
export function trackTicketWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", (posted) => {
    const action = posted.headers()["next-action"];
    if (
      posted.method() === "POST" &&
      action &&
      ticketWriteActionIds().has(action)
    ) {
      writes.push(posted.url());
    }
  });
  return writes;
}

function ticketWriteActionIds(): Set<string> {
  const manifestPath = defaultServerActionsManifestPath();
  let manifest: ServerReferenceManifest;
  try {
    manifest = readManifestCached({ manifestPath });
  } catch (error) {
    if (error instanceof Error && /not found/.test(error.message)) {
      const detail = error.message;
      throw new Error(
        `Ticket write tracking needs the server-reference manifest at ${manifestPath}; start the app and let the ticket route compile. (${detail})`,
      );
    }
    throw error;
  }
  const ids = new Set(
    Object.entries(manifest.node)
      .filter(([, reference]) => {
        const key = `${reference.filename ?? ""}#${reference.exportedName ?? ""}`;
        return TICKET_WRITE_ACTIONS.has(key);
      })
      .map(([id]) => id),
  );
  if (ids.size === 0) {
    throw new Error(
      `No ticket write action ids resolved from ${manifestPath}; expected one of ${[...TICKET_WRITE_ACTIONS].join(", ")}. The manifest may be stale or the ticket route not yet compiled.`,
    );
  }
  return ids;
}
