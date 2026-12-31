import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { assertLocalValue } from "@/lib/db/local-url";
import type { APIRequestContext } from "@playwright/test";
import { legacyDefaultAuthCookieName } from "@/lib/auth/cookies";

// Local-only real Auth/DB fixtures for the Showcase session-isolation specs.
// Every target is checked to be loopback; nothing here can touch a hosted
// project even if the shell carries foreign env values.
let envLoaded = false;

export function loadShowcaseAuthEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (existsSync(".env.test")) {
    const parsed = parseEnv(readFileSync(".env.test", "utf8"));
    for (const [key, value] of Object.entries(parsed)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const direct = process.env.DIRECT_DATABASE_URL;
  if (!url || !direct) {
    throw new Error(
      "Showcase auth fixtures need NEXT_PUBLIC_SUPABASE_URL and DIRECT_DATABASE_URL from .env.test",
    );
  }
  assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", url);
  assertLocalValue("DIRECT_DATABASE_URL", direct);
}

export function showcaseLegacyCookieBase(): string {
  loadShowcaseAuthEnv();
  const base = legacyDefaultAuthCookieName(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
  if (!base) throw new Error("Could not derive legacy cookie base");
  return base;
}

export type ShowcaseRealUser = {
  id: string;
  email: string;
  password: string;
  displayName: string;
};

export type ShowcaseSeededOrg = {
  id: string;
  slug: string;
  name: string;
};

export class ShowcaseRealFixture {
  readonly id = randomUUID().replace(/-/g, "").slice(0, 10);
  private users: ShowcaseRealUser[] = [];
  private organizations: string[] = [];
  private adminClient: SupabaseClient | null = null;
  private pgClient: pg.Client | null = null;

  async start(): Promise<void> {
    loadShowcaseAuthEnv();
    this.adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SECRET_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    this.pgClient = new pg.Client({
      connectionString: process.env.DIRECT_DATABASE_URL!,
    });
    await this.pgClient.connect();
  }

  get admin(): SupabaseClient {
    if (!this.adminClient) throw new Error("fixture not started");
    return this.adminClient;
  }

  get pg(): pg.Client {
    if (!this.pgClient) throw new Error("fixture not started");
    return this.pgClient;
  }

  async createUser(
    key: string,
    displayName: string,
  ): Promise<ShowcaseRealUser> {
    const email = `e2e+showcase-${this.id}-${key}-${randomUUID().slice(0, 6)}@example.test`;
    const password = `E2e-${randomUUID()}-aA1!`;
    const created = await this.admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: displayName },
    });
    if (created.error || !created.data.user) {
      throw new Error(`Could not create auth user: ${created.error?.message}`);
    }
    const user: ShowcaseRealUser = {
      id: created.data.user.id,
      email,
      password,
      displayName,
    };
    this.users.push(user);
    await this.pg.query(
      "insert into public.profiles (id, display_name) values ($1, $2)",
      [user.id, displayName],
    );
    return user;
  }

  async seedOrganization(input: {
    name: string;
    slug: string;
    ownerId: string;
  }): Promise<ShowcaseSeededOrg> {
    const inserted = await this.pg.query<{ id: string }>(
      "insert into public.organizations (name, slug) values ($1, $2) returning id",
      [input.name, input.slug],
    );
    const id = inserted.rows[0]!.id;
    this.organizations.push(id);
    await this.pg.query(
      "insert into public.organization_slugs (slug, organization_id) values ($1, $2)",
      [input.slug, id],
    );
    await this.pg.query(
      `insert into public.memberships (organization_id, user_id, role, status)
       values ($1, $2, 'owner', 'active')`,
      [id, input.ownerId],
    );
    return { id, slug: input.slug, name: input.name };
  }

  async signIn(
    context: { request: APIRequestContext },
    user: { email: string; password: string },
  ): Promise<void> {
    const response = await context.request.post("/api/test/session", {
      data: { email: user.email, password: user.password },
    });
    if (!response.ok()) {
      throw new Error(`Test session sign-in failed (${response.status()})`);
    }
  }

  async cleanup(): Promise<void> {
    if (this.pgClient) {
      try {
        const userIds = this.users.map((user) => user.id);
        if (this.organizations.length > 0) {
          await this.pgClient.query(
            "delete from public.memberships where organization_id = any($1::uuid[])",
            [this.organizations],
          );
          await this.pgClient.query(
            "delete from public.organization_slugs where organization_id = any($1::uuid[])",
            [this.organizations],
          );
          await this.pgClient.query(
            "delete from public.organizations where id = any($1::uuid[])",
            [this.organizations],
          );
        }
        if (userIds.length > 0) {
          await this.pgClient.query(
            "delete from public.notifications where recipient_user_id = any($1::uuid[])",
            [userIds],
          );
          await this.pgClient.query(
            "delete from public.memberships where user_id = any($1::uuid[])",
            [userIds],
          );
          await this.pgClient.query(
            "delete from public.profiles where id = any($1::uuid[])",
            [userIds],
          );
        }
      } finally {
        await this.pgClient.end();
        this.pgClient = null;
      }
    }
    if (this.adminClient) {
      for (const user of this.users) {
        const result = await this.adminClient.auth.admin.deleteUser(user.id);
        if (
          result.error &&
          !/not found|does not exist/i.test(result.error.message)
        ) {
          throw new Error(
            `Could not delete user ${user.id}: ${result.error.message}`,
          );
        }
      }
    }
  }
}

export type ParsedSessionCookie = {
  namePrefix: string;
  value: string;
  accessToken: string;
  subject: string;
};

export function parseSessionCookieValue(value: string): {
  accessToken: string;
  subject: string;
} {
  let raw = value;
  try {
    const decoded = decodeURIComponent(raw);
    if (decoded !== raw) raw = decoded;
  } catch {
    // Leave raw when it is not URL encoded.
  }
  const payload = raw.startsWith("base64-")
    ? Buffer.from(raw.slice("base64-".length), "base64url").toString("utf8")
    : raw;
  const session = JSON.parse(payload) as { access_token?: string };
  if (!session.access_token) throw new Error("Cookie carries no access token");
  const parts = session.access_token.split(".");
  if (parts.length !== 3) throw new Error("Malformed JWT");
  const claims = JSON.parse(
    Buffer.from(parts[1]!, "base64url").toString("utf8"),
  ) as { sub?: string };
  if (!claims.sub) throw new Error("JWT has no subject");
  return { accessToken: session.access_token, subject: claims.sub };
}

type BrowserCookie = { name: string; value: string };

function sessionCookieValue(
  cookies: readonly BrowserCookie[],
  base: string,
): string | null {
  const direct = cookies.find((cookie) => cookie.name === base)?.value;
  if (direct) return direct;
  const chunks: string[] = [];
  for (let index = 0; index < 32; index += 1) {
    const chunk = cookies.find((cookie) => cookie.name === `${base}.${index}`);
    if (!chunk) break;
    chunks.push(chunk.value);
  }
  return chunks.length > 0 ? chunks.join("") : null;
}

export function readSessionCookie(
  cookies: readonly BrowserCookie[],
  base: string,
): ParsedSessionCookie | null {
  const value = sessionCookieValue(cookies, base);
  if (!value) return null;
  const parsed = parseSessionCookieValue(value);
  return { namePrefix: base, value, ...parsed };
}

export function hasAnyCookie(
  cookies: readonly BrowserCookie[],
  base: string,
): boolean {
  return cookies.some((cookie) => {
    return (
      cookie.name === base ||
      cookie.name.startsWith(`${base}.`) ||
      cookie.name.startsWith(`${base}-`)
    );
  });
}
