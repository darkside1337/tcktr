import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
} from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];
const RUN_IDS_DIR = "test-results/run-ids";

export type E2eUser = {
  id: string;
  email: string;
  password: string;
};

type MembershipSeed = {
  userId: string;
  role: "owner" | "admin" | "agent" | "customer";
  status?: "active" | "suspended" | "removed";
};

export type OrganizationSeed = {
  name: string;
  slug: string;
  members: MembershipSeed[];
};

type TrackedTable =
  | "notifications"
  | "audit_events"
  | "message_attachments"
  | "messages"
  | "tickets"
  | "invitations"
  | "memberships"
  | "organization_slugs"
  | "organizations"
  | "profiles";

type LocalEnv = {
  supabaseUrl: string;
  secretKey: string;
  directDatabaseUrl: string;
};

function assertLocalURL(name: string, value: string) {
  if (!LOCAL_HOSTS.includes(new URL(value).hostname)) {
    throw new Error(
      `${name} points outside the local Supabase stack; refusing to run e2e`,
    );
  }
}

// Owns everything one test seeds. The fixture creates a fresh instance per
// test attempt, so a retry never inherits a previous attempt's rows or users.
export class Run {
  readonly id = randomUUID().replace(/-/g, "").slice(0, 10);

  private env: LocalEnv | undefined;
  private tracked = new Map<TrackedTable, Set<string>>();
  private userIds: string[] = [];
  private adminClient: SupabaseClient | undefined;
  private pgClient: pg.Client | undefined;
  private pgConnecting: Promise<pg.Client> | undefined;
  private pgFacade: pg.Client | undefined;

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

    assertLocalURL("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
    assertLocalURL("DIRECT_DATABASE_URL", directDatabaseUrl);

    this.env = { supabaseUrl, secretKey, directDatabaseUrl };

    mkdirSync(RUN_IDS_DIR, { recursive: true });
    writeFileSync(
      join(RUN_IDS_DIR, `${this.id}.json`),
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
              const client = await this.connectPg();
              return (client.query as (...rest: unknown[]) => unknown)(...args);
            };
          }
          if (property === "connect") {
            return () => this.connectPg();
          }
          if (property === "end") {
            return async () => {
              const client = await this.connectPg();
              return client.end();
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
      const membership = await this.pg.query<{ id: string }>(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, $3, $4)
         returning id`,
        [organizationId, member.userId, member.role, member.status ?? "active"],
      );
      this.track("memberships", membership.rows[0].id);
    }

    return organizationId;
  }

  async signIn(
    request: APIRequestContext,
    context: BrowserContext,
    user: E2eUser,
  ) {
    const response = await request.post("/api/test/session", {
      data: { email: user.email, password: user.password },
    });
    expect(response.ok()).toBeTruthy();

    const state = await request.storageState();
    await context.addCookies(state.cookies);
  }

  async cleanup() {
    let failure: unknown;

    try {
      if (this.pgClient) {
        try {
          await this.pgConnecting;
        } catch (error) {
          failure ??= error;
        }

        if (this.pgConnecting) {
          try {
            await this.pgConnecting;
            await this.deleteRows(this.pgClient);
          } catch (error) {
            failure ??= error;
          }
        }
      }
    } finally {
      if (this.pgClient) {
        try {
          await this.pgClient.end();
        } catch (error) {
          failure ??= error;
        }
      }
    }

    if (this.userIds.length > 0) {
      try {
        for (const id of this.userIds) {
          const { error } = await this.admin.auth.admin.deleteUser(id);
          if (error) {
            throw new Error(
              `Could not delete e2e user ${id}: ${error.message}`,
            );
          }
        }
      } catch (error) {
        failure ??= error;
      }
    }

    if (failure) {
      throw failure;
    }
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

  private connectPg(): Promise<pg.Client> {
    if (!this.env) {
      throw new Error("Call run.start() before using the database client");
    }
    if (!this.pgConnecting) {
      this.pgClient = new pg.Client({
        connectionString: this.env.directDatabaseUrl,
      });
      this.pgConnecting = this.pgClient
        .connect()
        .then(() => this.pgClient as pg.Client);
    }
    return this.pgConnecting;
  }

  private trackedIds(table: TrackedTable): string[] {
    return [...(this.tracked.get(table) ?? [])];
  }

  private async organizationIds(db: pg.Client): Promise<string[]> {
    const ids = new Set(this.trackedIds("organizations"));

    const bySlug = await db.query<{ organization_id: string }>(
      "select organization_id from public.organization_slugs where slug like $1",
      [`e2e-${this.id}-%`],
    );
    for (const row of bySlug.rows) {
      ids.add(row.organization_id);
    }

    if (this.userIds.length > 0) {
      const byMember = await db.query<{ organization_id: string }>(
        "select distinct organization_id from public.memberships where user_id = any($1::uuid[])",
        [this.userIds],
      );
      for (const row of byMember.rows) {
        ids.add(row.organization_id);
      }
    }

    return [...ids];
  }

  private async deleteRows(db: pg.Client) {
    const organizationIds = await this.organizationIds(db);
    const userIds = this.userIds;

    await db.query(
      `delete from public.notifications
        where id = any($1::uuid[])
           or organization_id = any($2::uuid[])
           or recipient_user_id = any($3::uuid[])`,
      [this.trackedIds("notifications"), organizationIds, userIds],
    );

    // Audit rows are append-only and the trigger fires for the fixture role
    // too, so suspend it for the delete and always restore it.
    const auditIds = this.trackedIds("audit_events");
    if (
      auditIds.length > 0 ||
      organizationIds.length > 0 ||
      userIds.length > 0
    ) {
      await db.query(
        "alter table public.audit_events disable trigger audit_events_append_only",
      );
      try {
        await db.query(
          `delete from public.audit_events
            where id = any($1::uuid[])
               or organization_id = any($2::uuid[])
               or actor_user_id = any($3::uuid[])`,
          [auditIds, organizationIds, userIds],
        );
      } finally {
        await db.query(
          "alter table public.audit_events enable trigger audit_events_append_only",
        );
      }
    }

    await db.query(
      `delete from public.message_attachments
        where id = any($1::uuid[])
           or organization_id = any($2::uuid[])
           or uploaded_by = any($3::uuid[])`,
      [this.trackedIds("message_attachments"), organizationIds, userIds],
    );

    await db.query(
      `delete from public.messages
        where id = any($1::uuid[])
           or organization_id = any($2::uuid[])
           or author_user_id = any($3::uuid[])`,
      [this.trackedIds("messages"), organizationIds, userIds],
    );

    await db.query(
      `delete from public.tickets
        where id = any($1::uuid[])
           or organization_id = any($2::uuid[])
           or customer_user_id = any($3::uuid[])
           or assignee_user_id = any($3::uuid[])`,
      [this.trackedIds("tickets"), organizationIds, userIds],
    );

    await db.query(
      `delete from public.invitations
        where id = any($1::uuid[])
           or organization_id = any($2::uuid[])
           or invited_by = any($3::uuid[])`,
      [this.trackedIds("invitations"), organizationIds, userIds],
    );

    await db.query(
      `delete from public.memberships
        where id = any($1::uuid[])
           or organization_id = any($2::uuid[])
           or user_id = any($3::uuid[])`,
      [this.trackedIds("memberships"), organizationIds, userIds],
    );

    await db.query(
      `delete from public.organization_slugs
        where slug = any($1::text[])
           or organization_id = any($2::uuid[])`,
      [this.trackedIds("organization_slugs"), organizationIds],
    );

    await db.query(
      "delete from public.organizations where id = any($1::uuid[])",
      [organizationIds],
    );

    await db.query("delete from public.profiles where id = any($1::uuid[])", [
      userIds,
    ]);
  }
}

export const test = base.extend<{ run: Run }>({
  run: async ({}, provide) => {
    const run = new Run();
    await run.start();
    try {
      await provide(run);
    } finally {
      await run.cleanup();
    }
  },
});

export { expect };
