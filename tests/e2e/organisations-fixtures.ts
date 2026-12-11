import { randomUUID } from "node:crypto";
import {
  expect,
  type APIRequestContext,
  type BrowserContext,
} from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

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

type OrganizationSeed = {
  name: string;
  slug: string;
  members: MembershipSeed[];
};

// Owns the accounts and rows one organisations spec seeds. Everything is
// namespaced by runId so a re-run against the same local database cannot read
// or delete another run's fixtures.
export class OrganisationFixtures {
  readonly runId = randomUUID().replace(/-/g, "").slice(0, 8);
  private postgres!: pg.Client;
  private admin!: SupabaseClient;
  private userIds: string[] = [];

  async start() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

    if (!supabaseUrl || !secretKey || !directDatabaseUrl) {
      throw new Error(
        "E2E needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:env`",
      );
    }

    if (!LOCAL_HOSTS.includes(new URL(supabaseUrl).hostname)) {
      throw new Error("E2E must run against the local Supabase stack");
    }

    this.admin = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    this.postgres = new pg.Client({ connectionString: directDatabaseUrl });
    await this.postgres.connect();
  }

  async createUser(key: string, displayName: string): Promise<E2eUser> {
    const email = `e2e+${this.runId}-${key}@example.test`;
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
    await this.postgres.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [data.user.id, displayName],
    );

    return { id: data.user.id, email, password };
  }

  async seedOrganization(seed: OrganizationSeed): Promise<string> {
    const inserted = await this.postgres.query<{ id: string }>(
      "insert into public.organizations (name, slug) values ($1, $2) returning id",
      [seed.name, seed.slug],
    );
    const organizationId = inserted.rows[0].id;

    await this.postgres.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [seed.slug, organizationId],
    );

    for (const member of seed.members) {
      await this.postgres.query(
        `insert into public.memberships (organization_id, user_id, role, status)
         values ($1, $2, $3, $4)`,
        [organizationId, member.userId, member.role, member.status ?? "active"],
      );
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
    const slugPrefix = `e2e-${this.runId}-`;
    const organizations = await this.postgres.query<{ id: string }>(
      `select distinct o.id
         from public.organizations o
        where o.slug like $1
           or exists (
             select 1 from public.memberships m
              where m.organization_id = o.id
                and m.user_id = any($2::uuid[])
           )`,
      [`${slugPrefix}%`, this.userIds],
    );
    const organizationIds = organizations.rows.map((row) => row.id);

    if (organizationIds.length > 0) {
      // Audit rows are append-only, and the trigger fires for the migration
      // role too, so suspend it around the fixture delete and restore it.
      await this.postgres.query(
        "alter table public.audit_events disable trigger audit_events_append_only",
      );
      try {
        await this.postgres.query(
          "delete from public.audit_events where organization_id = any($1::uuid[])",
          [organizationIds],
        );
      } finally {
        await this.postgres.query(
          "alter table public.audit_events enable trigger audit_events_append_only",
        );
      }

      await this.postgres.query(
        `delete from public.memberships
          where organization_id = any($1::uuid[]) or user_id = any($2::uuid[])`,
        [organizationIds, this.userIds],
      );
      await this.postgres.query(
        "delete from public.organization_slugs where organization_id = any($1::uuid[])",
        [organizationIds],
      );
      await this.postgres.query(
        "delete from public.organizations where id = any($1::uuid[])",
        [organizationIds],
      );
    }

    await this.postgres.query(
      "delete from public.profiles where id = any($1::uuid[])",
      [this.userIds],
    );

    for (const id of this.userIds) {
      await this.admin.auth.admin.deleteUser(id);
    }

    await this.postgres.end();
  }
}
