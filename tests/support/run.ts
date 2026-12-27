import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
} from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { assertLocalValue } from "@/lib/db/local-url";
import type { TicketPriority, TicketStatus } from "@/features/tickets/schemas";
import {
  generateInvitationToken,
  hashInvitationToken,
} from "@/features/invitations/domain/token";
import {
  deleteRunAttachmentObjects,
  deleteRunAvatarObjects,
  deleteRunOwnedRows,
  findRunAttachmentPaths,
  findRunAvatarPaths,
  quiescePage,
  type TrackedIds,
  type TrackedTable,
} from "./cleanup";
import { e2eRunDir } from "./run-dir";

// One pool per Playwright worker process: a Run lives for a single test, but
// the worker process outlives hundreds of them. allowExitOnIdle lets the worker
// exit without waiting for idle sockets.
let workerPool: pg.Pool | undefined;

type StoredCookie = Awaited<
  ReturnType<APIRequestContext["storageState"]>
>["cookies"][number];

function poolFor(connectionString: string): pg.Pool {
  workerPool ??= new pg.Pool({
    connectionString,
    max: 1,
    allowExitOnIdle: true,
  });
  return workerPool;
}

function isMissingAuthUserError(
  error: {
    status?: number;
    statusCode?: string | number;
    message?: string;
  } | null,
): boolean {
  if (!error) return false;
  const status = Number(error.status ?? error.statusCode);
  if (status === 404) return true;
  return /not found|does not exist|no such user|user_not_found/i.test(
    error.message ?? "",
  );
}

export type E2eUser = {
  id: string;
  email: string;
  password: string;
};

export type RunCleanupOptions = {
  // Keep the marker for the global teardown's crash recovery. The fixture sets
  // this after a failed test: an organisation created through the UI but never
  // tracked (the test failed before trackOrganizationBySlug) is only reachable
  // through the marker's run id and the guarded slug discovery.
  keepMarker?: boolean;
};

export type MembershipSeed = {
  userId: string;
  role: "owner" | "admin" | "agent" | "customer";
  status?: "active" | "suspended" | "removed" | "deleted_user";
};

export type OrganizationSeed = {
  name: string;
  slug: string;
  members: MembershipSeed[];
};

export type TicketSeed = {
  organizationId: string;
  number: number;
  customerUserId: string;
  subject: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeUserId?: string;
  // Applied on INSERT only; a later UPDATE is overwritten by the row trigger.
  updatedAt?: string;
};

export type MessageSeed = {
  ticketId: string;
  authorUserId: string;
  visibility: "public" | "internal";
  body: string;
  createdAt?: string;
};

export type InvitationSeed = {
  organizationId: string;
  email: string;
  role: "admin" | "agent" | "customer";
  invitedBy: string;
  expiresAt?: string | Date;
  acceptedAt?: string | Date;
  revokedAt?: string | Date;
};

export type SeededInvitation = {
  id: string;
  token: string;
  email: string;
  role: InvitationSeed["role"];
};

export type NotificationSeed = {
  recipientUserId: string;
  organizationId: string;
  ticketId: string;
  type: string;
};

type LocalEnv = {
  supabaseUrl: string;
  secretKey: string;
  directDatabaseUrl: string;
};

// Owns everything one test seeds. The fixture creates a fresh instance per
// test attempt, so a retry never inherits a previous attempt's rows or users.
export class Run {
  readonly id = randomUUID().replace(/-/g, "").slice(0, 10);

  // This invocation's marker directory, not a checkout-wide one: concurrent
  // Playwright runs must never tear down each other's fixtures.
  private readonly markerDir = e2eRunDir();
  private env: LocalEnv | undefined;
  private tracked = new Map<TrackedTable, Set<string>>();
  private userIds: string[] = [];
  private adminClient: SupabaseClient | undefined;
  private pgUsed = false;
  private pgFacade: pg.Client | undefined;
  // Per Run, not per worker: a test that signs a user out or rotates the
  // session must never leave stale cookies for the next test to replay.
  private readonly sessionCookies = new Map<string, StoredCookie[]>();

  async start() {
    if (this.env) return;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

    if (!supabaseUrl || !secretKey || !directDatabaseUrl) {
      throw new Error(
        "E2E needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
      );
    }

    assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
    assertLocalValue("DIRECT_DATABASE_URL", directDatabaseUrl);

    this.env = { supabaseUrl, secretKey, directDatabaseUrl };

    mkdirSync(this.markerDir, { recursive: true });
    writeFileSync(
      join(this.markerDir, `${this.id}.json`),
      `${JSON.stringify({ runId: this.id }, null, 2)}\n`,
    );
  }

  // A facade so the first query (not every test) pays for the connection.
  get pg(): pg.Client {
    if (!this.pgFacade) {
      this.pgFacade = new Proxy({} as pg.Client, {
        get: (_target, property: string | symbol) => {
          if (property === "query") {
            return async (...args: unknown[]) => {
              if (!this.env) {
                throw new Error(
                  "Call run.start() before using the database client",
                );
              }
              this.pgUsed = true;
              const pool = poolFor(this.env.directDatabaseUrl);
              return (pool.query as (...rest: unknown[]) => unknown)(...args);
            };
          }
          throw new Error(`run.pg.${String(property)} is not supported`);
        },
      });
    }
    return this.pgFacade;
  }

  track(table: TrackedTable, id: string) {
    const ids = this.tracked.get(table) ?? new Set<string>();
    ids.add(id);
    this.tracked.set(table, ids);
  }

  // A UI-created organisation has no seeded id to track. Look it up by the
  // slug the UI just navigated to and own it like any seeded organisation, so
  // normal cleanup never needs the crash-recovery discovery sweep.
  async trackOrganizationBySlug(slug: string): Promise<string> {
    const result = await this.pg.query<{ id: string }>(
      "select id from public.organizations where slug = $1",
      [slug],
    );
    const id = result.rows[0]?.id;
    if (!id) {
      throw new Error(`Could not track the e2e organisation with slug ${slug}`);
    }
    this.track("organizations", id);
    return id;
  }

  async createUser(key: string, displayName: string): Promise<E2eUser> {
    const email = `e2e+${this.id}-${key}@example.test`;
    const password = `E2e-${randomUUID()}-aA1!`;

    const { data, error } = await this.admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: displayName },
    });
    if (error || !data.user) {
      throw new Error(
        `Could not create the ${key} e2e user: ${error?.message}`,
      );
    }

    this.userIds.push(data.user.id);
    this.track("profiles", data.user.id);

    await this.pg.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [data.user.id, displayName],
    );

    return { id: data.user.id, email, password };
  }

  // Removes only the Auth identity, leaving the browser's still-valid JWT
  // cookie in place. Cleanup tolerates the identity already being gone.
  async deleteAuthIdentity(userId: string): Promise<void> {
    const { error } = await this.admin.auth.admin.deleteUser(userId);
    if (error && !isMissingAuthUserError(error)) {
      throw new Error(
        `Could not delete the e2e auth identity ${userId}: ${error.message}`,
      );
    }
  }

  async seedOrganization(seed: OrganizationSeed): Promise<string> {
    const inserted = await this.pg.query<{ id: string }>(
      "insert into public.organizations (name, slug) values ($1, $2) returning id",
      [seed.name, seed.slug],
    );
    const organizationId = inserted.rows[0].id;
    this.track("organizations", organizationId);

    await this.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [seed.slug, organizationId],
    );
    this.track("organization_slugs", seed.slug);

    for (const member of seed.members) {
      await this.seedMembership(organizationId, member);
    }

    return organizationId;
  }

  async seedMembership(
    organizationId: string,
    member: MembershipSeed,
  ): Promise<string> {
    const membership = await this.pg.query<{ id: string }>(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, $3, $4)
       returning id`,
      [organizationId, member.userId, member.role, member.status ?? "active"],
    );
    const id = membership.rows[0].id;
    this.track("memberships", id);
    return id;
  }

  // Mirror P-7's retained-profile anonymisation for a seeded deleted member.
  async markProfileDeleted(userId: string): Promise<void> {
    await this.pg.query(
      `update public.profiles
          set is_deleted = true,
              display_name = 'Deleted User',
              avatar_path = null
        where id = $1`,
      [userId],
    );
  }

  async seedTicket(seed: TicketSeed): Promise<string> {
    const inserted = await this.pg.query<{ id: string }>(
      `insert into public.tickets
         (organization_id, number, customer_user_id, subject, status, priority, assignee_user_id, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now()))
       returning id`,
      [
        seed.organizationId,
        seed.number,
        seed.customerUserId,
        seed.subject,
        seed.status ?? "open",
        seed.priority ?? "normal",
        seed.assigneeUserId ?? null,
        seed.updatedAt ?? null,
      ],
    );
    const ticketId = inserted.rows[0].id;
    this.track("tickets", ticketId);

    return ticketId;
  }

  async seedMessage(seed: MessageSeed): Promise<string> {
    const inserted = await this.pg.query<{ id: string }>(
      `insert into public.messages
         (organization_id, ticket_id, author_user_id, visibility, body, created_at)
       select t.organization_id, t.id, $2, $3, $4, coalesce($5::timestamptz, now())
         from public.tickets t
        where t.id = $1
       returning id`,
      [
        seed.ticketId,
        seed.authorUserId,
        seed.visibility,
        seed.body,
        seed.createdAt ?? null,
      ],
    );
    const messageId = inserted.rows[0]?.id;
    if (!messageId) {
      throw new Error(`Could not seed a message for ticket ${seed.ticketId}`);
    }

    this.track("messages", messageId);
    return messageId;
  }

  // A real invitation with the production token hash, so the P-14 row states
  // and the P-06 acceptance routes see exactly what the app writes.
  async seedInvitation(seed: InvitationSeed): Promise<SeededInvitation> {
    const token = generateInvitationToken();
    const email = seed.email.trim().toLowerCase();

    const inserted = await this.pg.query<{ id: string }>(
      `insert into public.invitations
         (organization_id, email, role, token_hash, expires_at, accepted_at, revoked_at, invited_by)
       values ($1, $2, $3, $4, coalesce($5::timestamptz, now() + interval '7 days'), $6::timestamptz, $7::timestamptz, $8)
       returning id`,
      [
        seed.organizationId,
        email,
        seed.role,
        hashInvitationToken(token),
        seed.expiresAt ?? null,
        seed.acceptedAt ?? null,
        seed.revokedAt ?? null,
        seed.invitedBy,
      ],
    );

    const id = inserted.rows[0].id;
    this.track("invitations", id);

    return { id, token, email, role: seed.role };
  }

  async seedNotification(seed: NotificationSeed): Promise<string> {
    const id = randomUUID();
    this.track("notifications", id);
    await this.pg.query(
      `insert into public.notifications
         (id, recipient_user_id, organization_id, ticket_id, type, payload, read_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, null)`,
      [
        id,
        seed.recipientUserId,
        seed.organizationId,
        seed.ticketId,
        seed.type,
        JSON.stringify({ ticketId: seed.ticketId, eventId: randomUUID() }),
      ],
    );
    return id;
  }

  async signIn(
    request: APIRequestContext,
    context: BrowserContext,
    user: E2eUser,
  ) {
    // One real GoTrue sign-in per user per Run; later sign-ins for the same
    // user only replay the saved cookies (valid for the local 1h JWT expiry).
    let cookies = this.sessionCookies.get(user.id);
    if (!cookies) {
      const response = await request.post("/api/test/session", {
        data: { email: user.email, password: user.password },
      });
      expect(response.ok()).toBeTruthy();
      const state = await request.storageState();
      cookies = state.cookies;
      this.sessionCookies.set(user.id, cookies);
    }
    await context.clearCookies();
    await context.addCookies(cookies);
  }

  async cleanup(options: RunCleanupOptions = {}) {
    let failure: unknown;
    let rowsFailed = false;

    if (this.pgUsed) {
      try {
        await this.deleteRows(this.pg);
      } catch (error) {
        failure ??= error;
        rowsFailed = true;
      }
    }

    // If row deletion failed, keep the users: their email is the only handle
    // global teardown has to retry the rows on the next run.
    if (this.userIds.length > 0 && !rowsFailed) {
      const results = await Promise.allSettled(
        this.userIds.map((id) => this.admin.auth.admin.deleteUser(id)),
      );
      results.forEach((result, index) => {
        if (result.status === "rejected") {
          failure ??= result.reason;
          return;
        }
        if (result.value.error && !isMissingAuthUserError(result.value.error)) {
          failure ??= new Error(
            `Could not delete e2e user ${this.userIds[index]}: ${result.value.error.message}`,
          );
        }
      });
    }

    if (failure) {
      // Keep the marker: global teardown retries this run from it.
      throw failure;
    }
    if (options.keepMarker) {
      // The test failed after this run cleaned up. The marker stays so global
      // teardown can still discover an untracked organisation by its run-prefixed
      // slug, even though this run's users are already gone.
      return;
    }
    rmSync(join(this.markerDir, `${this.id}.json`), { force: true });
  }

  private get admin(): SupabaseClient {
    if (!this.env) {
      throw new Error("Call run.start() before using the admin client");
    }
    if (!this.adminClient) {
      this.adminClient = createClient(
        this.env.supabaseUrl,
        this.env.secretKey,
        {
          auth: { autoRefreshToken: false, persistSession: false },
        },
      );
    }
    return this.adminClient;
  }

  private trackedIds(table: TrackedTable): string[] {
    return [...(this.tracked.get(table) ?? [])];
  }

  private trackedSnapshot(): TrackedIds {
    const snapshot: TrackedIds = {};
    for (const [table, ids] of this.tracked) {
      snapshot[table] = [...ids];
    }
    return snapshot;
  }

  private async deleteRows(db: pg.Client) {
    // Tracked ids are authoritative. A live run never discovers organisations:
    // the global teardown's recovery sweep owns that after a crash.
    const owned = {
      organizationIds: this.trackedIds("organizations"),
      userIds: this.userIds,
      trackedIds: this.trackedSnapshot(),
    };
    const attachmentPaths = await findRunAttachmentPaths(db, owned);
    await deleteRunAttachmentObjects(this.admin, attachmentPaths);
    const avatarPaths = await findRunAvatarPaths(db, owned);
    await deleteRunAvatarObjects(this.admin, avatarPaths);
    await deleteRunOwnedRows(db, owned);
  }
}

export const test = base.extend<{ run: Run }>({
  run: async ({ page }, provide, testInfo) => {
    const run = new Run();
    await run.start();
    try {
      await provide(run);
    } finally {
      // Settle in-flight writes, then close the page, before deleting rows.
      // Cleanup still runs (and its failure still propagates) if quiescing
      // itself throws. A failed or interrupted attempt keeps its marker so
      // global teardown can recover anything the test created but never tracked.
      try {
        await quiescePage(page);
      } finally {
        await run.cleanup({ keepMarker: testInfo.status !== "passed" });
      }
    }
  },
});

export { expect };
