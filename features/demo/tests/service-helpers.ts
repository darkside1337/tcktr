import type pg from "pg";
import { createServerClient } from "@supabase/ssr";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import type { DemoCookieWrite } from "@/features/demo/server/cookies";
import {
  authCookieNameForMode,
  isAuthCookieNameForMode,
} from "@/lib/auth/cookies";

export type DemoJar = Map<string, string>;

export function jarFromWrites(
  writes: readonly DemoCookieWrite[],
  previous: DemoJar = new Map(),
): DemoJar {
  const jar = new Map(previous);
  for (const write of writes) {
    if (write.value === "" || write.options.maxAge === 0) {
      jar.delete(write.name);
    } else {
      jar.set(write.name, write.value);
    }
  }
  return jar;
}

export function jarFromResponse(
  response: Response,
  previous: DemoJar = new Map(),
): DemoJar {
  const jar = new Map(previous);
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";");
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    const expired =
      value === "" ||
      attributes.some((attribute) =>
        /^\s*max-age\s*=\s*0\s*$/i.test(attribute),
      );
    if (expired) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
  return jar;
}

export function cookieHeader(jar: ReadonlyMap<string, string>): string {
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

export function cookieHeaderFromWrites(
  writes: readonly DemoCookieWrite[],
  previous: DemoJar = new Map(),
): string {
  return cookieHeader(jarFromWrites(writes, previous));
}

export function postRequest(
  path: string,
  options: {
    jar?: ReadonlyMap<string, string>;
    headers?: Record<string, string>;
    body?: string;
    omitOrigin?: boolean;
  } = {},
): Request {
  const headers: Record<string, string> = {
    ...(options.omitOrigin
      ? {}
      : {
          origin: "http://localhost:3000",
          "sec-fetch-site": "same-origin",
        }),
    ...(options.jar && options.jar.size > 0
      ? { cookie: cookieHeader(options.jar) }
      : {}),
    ...options.headers,
  };
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: options.body,
  });
}

export async function sessionFromJar(
  jar: ReadonlyMap<string, string>,
  mode: "real" | "demo" = "demo",
) {
  const list = [...jar]
    .filter(([name]) => isAuthCookieNameForMode(name, mode))
    .map(([name, value]) => ({ name, value }));
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: {
        name: authCookieNameForMode(mode),
        secure: process.env.NODE_ENV === "production",
      },
      cookies: {
        getAll: () => list,
        setAll: () => {},
      },
    },
  );
  const userResult = await client.auth.getUser();
  const user = userResult.data.user ?? null;
  const claimsResult = await client.auth.getClaims();
  const rawClaims = claimsResult.data?.claims;
  const claims =
    rawClaims && typeof rawClaims.sub === "string"
      ? ({
          sub: rawClaims.sub,
          claims: Object.fromEntries(Object.entries(rawClaims)),
        } satisfies VerifiedClaims)
      : null;
  return { user, claims, userError: userResult.error };
}

export type AssignmentRow = {
  id: string;
  tokenHash: string;
  state: string;
  organizationId: string | null;
  organizationSlug: string | null;
  customerId: string | null;
  agentId: string | null;
  ownerId: string | null;
  ipHash: string;
  idleExpiresAt: Date | null;
  expiresAt: Date | null;
  snapshotCaptured: boolean;
  domainPurgedAt: Date | null;
  purgedAt: Date | null;
};

export async function assignmentByTokenHash(
  postgres: pg.Client,
  tokenHash: string,
): Promise<AssignmentRow | null> {
  const result = await postgres.query<{
    id: string;
    token_hash: string;
    state: string;
    organization_id: string | null;
    organization_slug: string | null;
    customer_user_id: string | null;
    agent_user_id: string | null;
    owner_user_id: string | null;
    ip_hash: string;
    idle_expires_at: Date | null;
    expires_at: Date | null;
    snapshot_captured: boolean;
    domain_purged_at: Date | null;
    purged_at: Date | null;
  }>(
    `select a.id, a.token_hash, a.state, a.organization_id,
            o.slug as organization_slug,
            a.customer_user_id, a.agent_user_id, a.owner_user_id,
            a.ip_hash, a.idle_expires_at, a.expires_at,
            a.snapshot_captured, a.domain_purged_at, a.purged_at
       from private.demo_assignments a
       left join public.organizations o on o.id = a.organization_id
      where a.token_hash = $1`,
    [tokenHash],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    tokenHash: row.token_hash,
    state: row.state,
    organizationId: row.organization_id,
    organizationSlug: row.organization_slug,
    customerId: row.customer_user_id,
    agentId: row.agent_user_id,
    ownerId: row.owner_user_id,
    ipHash: row.ip_hash,
    idleExpiresAt: row.idle_expires_at,
    expiresAt: row.expires_at,
    snapshotCaptured: row.snapshot_captured,
    domainPurgedAt: row.domain_purged_at,
    purgedAt: row.purged_at,
  };
}

export async function baselineAssignmentIds(
  postgres: pg.Client,
): Promise<Set<string>> {
  const result = await postgres.query<{ id: string }>(
    "select id from private.demo_assignments",
  );
  return new Set(result.rows.map((row) => row.id));
}

export async function purgeAndDeleteNewAssignments(
  postgres: pg.Client,
  baseline: ReadonlySet<string>,
  purge: (assignmentId: string) => Promise<unknown>,
): Promise<string[]> {
  const result = await postgres.query<{ id: string }>(
    "select id from private.demo_assignments",
  );
  const created = result.rows
    .map((row) => row.id)
    .filter((id) => !baseline.has(id));
  for (const id of created) {
    try {
      await purge(id);
    } catch {
      // The after-suite cleanup still removes the registry rows; tests fail
      // separately on the assertions they own.
    }
  }
  if (created.length > 0) {
    await postgres.query(
      "delete from private.demo_assignments where id = any($1::uuid[])",
      [created],
    );
  }
  return created;
}

export async function countDemoAuthUsers(
  postgres: pg.Client,
  assignmentId?: string,
): Promise<number> {
  const pattern = assignmentId
    ? `demo-${assignmentId}-%@demo.invalid`
    : "demo-%@demo.invalid";
  const result = await postgres.query<{ total: number }>(
    "select count(*)::int as total from auth.users where email like $1",
    [pattern],
  );
  return result.rows[0]?.total ?? 0;
}

export async function activeDemoCount(postgres: pg.Client): Promise<number> {
  const result = await postgres.query<{ total: number }>(
    "select count(*)::int as total from private.demo_assignments where state in ('provisioning', 'active')",
  );
  return result.rows[0]?.total ?? 0;
}

export async function countDemoAssignmentsOutsideBaseline(
  postgres: pg.Client,
  baseline: ReadonlySet<string>,
): Promise<number> {
  const result = await postgres.query<{ total: number }>(
    "select count(*)::int as total from private.demo_assignments where not (id = any($1::uuid[]))",
    [[...baseline]],
  );
  return result.rows[0]?.total ?? 0;
}

export type DemoAuthUserRow = {
  id: string;
  email: string;
  persona: string;
  appMetadata: Record<string, unknown>;
};

export async function demoAuthUsersForAssignment(
  postgres: pg.Client,
  assignmentId: string,
): Promise<DemoAuthUserRow[]> {
  const result = await postgres.query<{
    id: string;
    email: string;
    persona: string;
    app_metadata: Record<string, unknown>;
  }>(
    `select id, email,
            raw_app_meta_data ->> 'demo_persona' as persona,
            raw_app_meta_data as app_metadata
       from auth.users
      where raw_app_meta_data ->> 'tcktr_demo' = 'true'
        and raw_app_meta_data ->> 'demo_assignment_id' = $1
      order by email`,
    [assignmentId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    email: row.email,
    persona: row.persona,
    appMetadata: row.app_metadata ?? {},
  }));
}
