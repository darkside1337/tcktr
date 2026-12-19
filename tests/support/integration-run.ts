import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  ensureIntegrationRunDir,
  integrationRunDir,
} from "./integration-run-dir";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { assertLocalValue } from "../../lib/db/local-url";
import {
  createAuthenticatedAuthUser,
  createConfirmedAuthUser,
  createUnconfirmedAuthUser,
  deleteAuthUser,
  type AuthenticatedTestUser,
  type TestAuthUser,
} from "./auth-users";
import {
  deleteRunAttachmentObjects,
  deleteRunAvatarObjects,
  deleteRunOwnedRows,
  findRunAttachmentPaths,
  findRunOrganizationIds,
  type RunOwnedIds,
  type TrackedIds,
  type TrackedTable,
} from "./cleanup";
import { requiredEnv } from "./env";

export type { AuthenticatedTestUser, TestAuthUser };

/** Root directory holding per-invocation integration marker directories. Gitignored. */
export const INTEGRATION_MARKERS_DIR = ".test-runs/integration";

/** JSON shape written to `.test-runs/integration/<runId>.json`. */
export type IntegrationRunMarker = {
  runId: string;
  prefix?: string;
  organizationIds: string[];
  userIds: string[];
  profileIds: string[];
  trackedIds: TrackedIds;
  authUserIds: string[];
  attachmentPaths: string[];
  avatarPaths: string[];
};

/**
 * One line of `.test-runs/integration/<runId>.journal`: the ids added by a
 * single tracking call. The marker file holds the base snapshot; the sweep
 * merges every journal line over it.
 */
export type IntegrationRunDelta = {
  organizationIds?: string[];
  userIds?: string[];
  profileIds?: string[];
  trackedIds?: TrackedIds;
  authUserIds?: string[];
  attachmentPaths?: string[];
  avatarPaths?: string[];
};

/** Input for {@link IntegrationRun.createAuthenticatedUser}; env defaults apply when omitted. */
export type CreateAuthenticatedUserInput = {
  key: string;
  randomSuffixLength?: number;
  makePassword?: () => string;
  supabaseUrl?: string;
  publishableKey?: string;
  onCreated?: (id: string) => void;
};

/** Optional clients for {@link IntegrationRun.cleanup}; created from env when omitted. */
export type IntegrationCleanupOptions = {
  /** Connected direct-database client to reuse; not closed by the run. */
  db?: pg.Client;
  /** Supabase admin (secret-key) client for storage deletion; not closed. */
  admin?: SupabaseClient;
};

function sanitizeSlugPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

/**
 * Local-only Supabase admin client from `NEXT_PUBLIC_SUPABASE_URL` +
 * `SUPABASE_SECRET_KEY`. Throws when env is missing or the host is not local.
 */
export function createIntegrationAdminClient(): SupabaseClient {
  const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const secretKey = requiredEnv("SUPABASE_SECRET_KEY");
  assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
  return createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Deletes an auth user via {@link deleteAuthUser}, treating an already-missing
 * user as success so crash-recovery sweeps can safely retry. Other failures throw.
 */
export async function deleteAuthUserIdempotent(id: string): Promise<void> {
  try {
    await deleteAuthUser(id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/not found|does not exist|no such user|user_not_found/i.test(message)) {
      return;
    }
    throw error;
  }
}

/**
 * One integration run's owned ids, unique slugs/emails and crash marker.
 *
 * Create with {@link createIntegrationRun} at module/setup scope, track every
 * row/user/object the test creates, then `await run.cleanup()` in `afterAll`.
 * The marker is written immediately, and every tracking change appends one
 * synchronous journal line next to it (O(1) instead of re-serializing the
 * growing marker), so the integration global teardown can finish cleanup for
 * a crashed run. Tracking throws if the journal cannot be written.
 */
export class IntegrationRun {
  /** Random short id derived from `randomUUID()`; embedded in slugs and emails. */
  readonly id: string;
  /** `` `e2e+${id}` `` so existing teardown email matching finds this run's users. */
  readonly emailPrefix: string;
  /** Sanitized optional prefix included in {@link slug} output, when given. */
  readonly prefix?: string;
  /** Path of this run's crash-recovery marker file. */
  readonly markerPath: string;
  /** Path of this run's append-only journal of tracked ids. */
  readonly journalPath: string;

  private tracked = new Map<TrackedTable, Set<string>>();
  private organizationIds = new Set<string>();
  private userIds = new Set<string>();
  private authIds = new Set<string>();
  private attachmentPathSet = new Set<string>();
  private avatarPathSet = new Set<string>();
  private slugCounts = new Map<string, number>();
  private markerWriteCount = 0;

  constructor(prefix?: string) {
    this.id = randomUUID().replace(/-/g, "").slice(0, 10);
    const cleanPrefix = prefix ? sanitizeSlugPart(prefix) : "";
    this.prefix = cleanPrefix || undefined;
    this.emailPrefix = `e2e+${this.id}`;
    const dir = integrationRunDir();
    this.markerPath = join(dir, `${this.id}.json`);
    this.journalPath = join(dir, `${this.id}.journal`);
    this.persistMarker();
  }

  /** Fresh `crypto.randomUUID()` for ids created inside this run. */
  uuid(): string {
    return randomUUID();
  }

  /**
   * Unique, URL/DB-safe slug: `e2e-<id>-<sanitized name>` (plus the run prefix
   * when given). Repeated names gain `-2`, `-3`, … so every call is unique.
   */
  slug(name: string): string {
    const cleanName = sanitizeSlugPart(name) || "item";
    const base = this.prefix ? `${this.prefix}-${cleanName}` : cleanName;
    const count = (this.slugCounts.get(base) ?? 0) + 1;
    this.slugCounts.set(base, count);
    const suffix = count === 1 ? "" : `-${count}`;
    return `e2e-${this.id}-${base}${suffix}`;
  }

  /** Tracks a row id for cleanup; `organizations`/`profiles` also feed `ownedIds()`. */
  track(table: TrackedTable, id: string): void {
    this.addTracked(table, id);
    if (table === "organizations") {
      this.organizationIds.add(id);
    }
    if (table === "profiles") {
      this.userIds.add(id);
    }
    this.appendDelta({
      trackedIds: { [table]: [id] },
      ...(table === "organizations" ? { organizationIds: [id] } : {}),
      ...(table === "profiles" ? { userIds: [id], profileIds: [id] } : {}),
    });
  }

  /** Tracks an organization id (also tracked as an `organizations` row). */
  trackOrganization(id: string): void {
    this.track("organizations", id);
  }

  /** Tracks a profile id; profile ids are the `userIds` cleanup deletes by. */
  trackProfile(id: string): void {
    this.track("profiles", id);
  }

  /** Alias for {@link trackProfile}. */
  trackUser(id: string): void {
    this.trackProfile(id);
  }

  /** Tracks an auth user id for deletion through the Admin API at cleanup. */
  trackAuthUser(id: string): void {
    this.authIds.add(id);
    this.appendDelta({ authUserIds: [id] });
  }

  /**
   * Tracks a storage object path for deletion at cleanup and returns it.
   * With no argument a fresh `uuid()` path is generated and tracked.
   */
  trackAttachmentPath(path: string = this.uuid()): string {
    this.attachmentPathSet.add(path);
    this.appendDelta({ attachmentPaths: [path] });
    return path;
  }

  /** Tracks an avatar storage object path for deletion at cleanup and returns it. */
  trackAvatarPath(path: string): string {
    this.avatarPathSet.add(path);
    this.appendDelta({ avatarPaths: [path] });
    return path;
  }

  /** Snapshot of what cleanup will delete, as accepted by `deleteRunOwnedRows`. */
  ownedIds(): RunOwnedIds {
    return {
      organizationIds: [...this.organizationIds],
      userIds: [...this.userIds],
      trackedIds: this.trackedSnapshot(),
    };
  }

  /** Auth user ids registered for Admin-API deletion at cleanup. */
  get trackedAuthUserIds(): readonly string[] {
    return [...this.authIds];
  }

  /** Attachment storage paths registered for deletion at cleanup. */
  get trackedAttachmentPaths(): readonly string[] {
    return [...this.attachmentPathSet];
  }

  /** Avatar storage paths registered for deletion at cleanup. */
  get trackedAvatarPaths(): readonly string[] {
    return [...this.avatarPathSet];
  }

  /**
   * Creates a confirmed auth user (via `createConfirmedAuthUser(this.id, key)`)
   * and registers it for cleanup. Insert its `profiles` row with the same id
   * where the test needs one; a missing profile is a no-op delete.
   */
  async createConfirmedUser(key: string): Promise<TestAuthUser> {
    const user = await createConfirmedAuthUser(this.id, key);
    this.registerCreatedAuthUser(user.id);
    return user;
  }

  /** Unconfirmed variant of {@link createConfirmedUser}. */
  async createUnconfirmedUser(key: string): Promise<TestAuthUser> {
    const user = await createUnconfirmedAuthUser(this.id, key);
    this.registerCreatedAuthUser(user.id);
    return user;
  }

  /**
   * Creates a confirmed, signed-in auth user via `createAuthenticatedAuthUser`
   * with this run's `emailPrefix`. The id is registered (and persisted to the
   * marker) in `onCreated`, before sign-in, so a sign-in failure still cleans up.
   */
  async createAuthenticatedUser(
    input: CreateAuthenticatedUserInput,
  ): Promise<AuthenticatedTestUser> {
    return createAuthenticatedAuthUser({
      emailPrefix: this.emailPrefix,
      key: input.key,
      randomSuffixLength: input.randomSuffixLength ?? 8,
      makePassword: input.makePassword ?? (() => `E2e!${randomUUID()}`),
      supabaseUrl: input.supabaseUrl ?? requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
      publishableKey:
        input.publishableKey ??
        requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
      onCreated: (id) => {
        this.registerCreatedAuthUser(id);
        input.onCreated?.(id);
      },
    });
  }

  /**
   * Deletes tracked attachment objects, then every owned row, then tracked auth
   * users, and removes the crash marker only after all of that succeeds.
   * Attachment paths are tracked paths plus paths found through owned rows.
   * Organizations discoverable by slug prefix or membership are included.
   * Failures are never swallowed and the marker is kept for the global sweep.
   * A caller-supplied `db` is reused and not closed; an owned `db` is closed.
   */
  async cleanup(options: IntegrationCleanupOptions = {}): Promise<void> {
    const owned = this.ownedIds();
    let db = options.db;
    let createdDb = false;
    let failure: unknown;

    try {
      if (!db) {
        db = new pg.Client({
          connectionString: requiredEnv("DIRECT_DATABASE_URL"),
        });
        createdDb = true;
        await db.connect();
      }

      const organizationIds = new Set(owned.organizationIds);
      for (const id of await findRunOrganizationIds(
        db,
        this.id,
        owned.userIds,
      )) {
        organizationIds.add(id);
      }
      const expanded: RunOwnedIds = {
        organizationIds: [...organizationIds],
        userIds: owned.userIds,
        trackedIds: owned.trackedIds,
      };

      const dbPaths = await findRunAttachmentPaths(db, expanded);
      const paths = [
        ...new Set([...this.attachmentPathSet, ...dbPaths]),
      ].filter((path) => path.length > 0);
      const avatarPaths = [...this.avatarPathSet].filter(
        (path) => path.length > 0,
      );
      if (paths.length > 0 || avatarPaths.length > 0) {
        const admin = options.admin ?? createIntegrationAdminClient();
        if (paths.length > 0) {
          await deleteRunAttachmentObjects(admin, paths);
        }
        if (avatarPaths.length > 0) {
          await deleteRunAvatarObjects(admin, avatarPaths);
        }
      }

      await deleteRunOwnedRows(db, expanded);

      const authFailures: string[] = [];
      for (const id of this.authIds) {
        try {
          await deleteAuthUserIdempotent(id);
        } catch (error) {
          authFailures.push(
            error instanceof Error ? error.message : String(error),
          );
        }
      }
      if (authFailures.length > 0) {
        throw new Error(
          `Integration run ${this.id} could not delete its auth users:\n${authFailures.join("\n")}`,
        );
      }
    } catch (error) {
      failure = error;
    } finally {
      if (createdDb && db) {
        try {
          await db.end();
        } catch (error) {
          failure ??= error;
        }
      }
    }

    if (failure) {
      throw failure;
    }
    rmSync(this.markerPath, { force: true });
    rmSync(this.journalPath, { force: true });
  }

  private addTracked(table: TrackedTable, id: string): void {
    const ids = this.tracked.get(table) ?? new Set<string>();
    ids.add(id);
    this.tracked.set(table, ids);
  }

  private registerCreatedAuthUser(id: string): void {
    this.authIds.add(id);
    this.userIds.add(id);
    this.addTracked("profiles", id);
    this.appendDelta({
      authUserIds: [id],
      userIds: [id],
      profileIds: [id],
      trackedIds: { profiles: [id] },
    });
  }

  private trackedSnapshot(): TrackedIds {
    const snapshot: Partial<Record<TrackedTable, string[]>> = {};
    for (const [table, ids] of this.tracked) {
      snapshot[table] = [...ids];
    }
    return snapshot;
  }

  private marker(): IntegrationRunMarker {
    const userIds = [...this.userIds];
    return {
      runId: this.id,
      ...(this.prefix ? { prefix: this.prefix } : {}),
      organizationIds: [...this.organizationIds],
      userIds,
      profileIds: [...userIds],
      trackedIds: this.trackedSnapshot(),
      authUserIds: [...this.authIds],
      attachmentPaths: [...this.attachmentPathSet],
      avatarPaths: [...this.avatarPathSet],
    };
  }

  // One small synchronous line per tracking call: the id is on disk before the
  // call returns (same crash guarantee as rewriting the marker) but the write
  // stays O(1) instead of re-serializing everything tracked so far.
  private appendDelta(delta: IntegrationRunDelta): void {
    ensureIntegrationRunDir();
    appendFileSync(this.journalPath, `${JSON.stringify(delta)}\n`);
  }

  // Synchronous temp-file + rename so a crash mid-write never leaves a torn
  // marker, and the global sweep only ever sees complete JSON.
  private persistMarker(): void {
    const dir = ensureIntegrationRunDir();
    this.markerWriteCount += 1;
    const tempPath = join(
      dir,
      `.${this.id}.${process.pid}.${this.markerWriteCount}.tmp`,
    );
    writeFileSync(tempPath, `${JSON.stringify(this.marker(), null, 2)}\n`);
    renameSync(tempPath, this.markerPath);
  }
}

/** Creates an {@link IntegrationRun} and writes its crash-recovery marker immediately. */
export function createIntegrationRun(prefix?: string): IntegrationRun {
  return new IntegrationRun(prefix);
}
