import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import {
  ConflictError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";
import { createOrganization } from "../mutations";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const ids = {
  creator: "91000000-0000-4000-8000-000000000001",
  otherOwner: "91000000-0000-4000-8000-000000000002",
  suspended: "91000000-0000-4000-8000-000000000003",
  seededOrg: "9a100000-0000-4000-8000-000000000001",
} as const;

const slugs = {
  created: "p3-created-org",
  historical: "p3-historical-org",
  seeded: "p3-seeded-org",
  duplicate: "p3-duplicate-org",
  invalid: "p3-invalid-org",
} as const;

const createdSlugs = [
  slugs.created,
  slugs.historical,
  slugs.duplicate,
  slugs.invalid,
] as const;

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

const createdOrganizationIds = `select id from public.organizations where slug = any($1::text[])`;
const cleanupOrganizationIds = `select id from public.organizations where slug = any($1::text[]) or id = $2`;

// Audit rows are append-only and the trigger fires for the migration role too,
// so fixture cleanup has to suspend it around the delete and restore it.
async function deleteAuditEvents(text: string, values: unknown[]) {
  await postgres.query(
    "alter table public.audit_events disable trigger audit_events_append_only",
  );
  try {
    await postgres.query(text, values);
  } finally {
    await postgres.query(
      "alter table public.audit_events enable trigger audit_events_append_only",
    );
  }
}

async function cleanFixtures() {
  await deleteAuditEvents(
    `delete from public.audit_events
       where organization_id in (${cleanupOrganizationIds})
          or payload->>'slug' = any($1::text[])`,
    [createdSlugs, ids.seededOrg],
  );
  await postgres.query(
    `delete from public.memberships
       where organization_id in (${cleanupOrganizationIds})
          or user_id = any($3::uuid[])`,
    [createdSlugs, ids.seededOrg, [ids.creator, ids.otherOwner, ids.suspended]],
  );
  await postgres.query(
    `delete from public.organization_slugs
       where organization_id in (${cleanupOrganizationIds})
          or slug = any($1::text[])`,
    [createdSlugs, ids.seededOrg],
  );
  await postgres.query(
    `delete from public.organizations where slug = any($1::text[]) or id = $2`,
    [createdSlugs, ids.seededOrg],
  );
  await postgres.query(
    `delete from public.profiles where id = any($1::uuid[])`,
    [[ids.creator, ids.otherOwner, ids.suspended]],
  );
}

async function countsFor(slug: string) {
  const result = await postgres.query<{
    organizations: number;
    slugs: number;
    memberships: number;
    audits: number;
  }>(
    `select
       (select count(*)::int from public.organizations where slug = $1) as organizations,
       (select count(*)::int from public.organization_slugs where slug = $1) as slugs,
       (select count(*)::int from public.memberships
         where user_id = $2
           and organization_id in (select id from public.organizations where slug = $1)) as memberships,
       (select count(*)::int from public.audit_events
         where payload->>'slug' = $1) as audits`,
    [slug, ids.creator],
  );
  return result.rows[0];
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
  await cleanFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Creator'),
       ($2, 'Other Owner'),
       ($3, 'Suspended')`,
    [ids.creator, ids.otherOwner, ids.suspended],
  );

  // Another organisation already holds `p3-historical-org` in its slug
  // history. Its current slug is different, so only the history row can
  // collide after the organisation insert has succeeded.
  await postgres.query(
    `insert into public.organizations (id, name, slug) values ($1, 'Seeded Org', $2)`,
    [ids.seededOrg, slugs.seeded],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $2),
       ($3, $2)`,
    [slugs.seeded, ids.seededOrg, slugs.historical],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'agent', 'suspended')`,
    [ids.seededOrg, ids.otherOwner, ids.suspended],
  );
});

beforeEach(async () => {
  await deleteAuditEvents(
    `delete from public.audit_events
       where organization_id in (${createdOrganizationIds})
          or payload->>'slug' = any($1::text[])`,
    [createdSlugs],
  );
  await postgres.query(
    `delete from public.memberships
       where organization_id in (${createdOrganizationIds})
          or user_id = $2`,
    [createdSlugs, ids.creator],
  );
  await postgres.query(
    `delete from public.organization_slugs
       where organization_id in (${createdOrganizationIds})`,
    [createdSlugs],
  );
  await postgres.query(
    `delete from public.organizations where slug = any($1::text[])`,
    [createdSlugs],
  );
});

afterAll(async () => {
  await cleanFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("createOrganization", () => {
  it("creates the organisation, sole owner, current slug row and audit event together", async () => {
    const result = await createOrganization(claimsFor(ids.creator), {
      name: "  Northwind Support  ",
      slug: slugs.created,
    });

    expect(result.slug).toBe(slugs.created);

    const organization = await postgres.query<{
      id: string;
      name: string;
      slug: string;
    }>("select id, name, slug from public.organizations where slug = $1", [
      slugs.created,
    ]);
    expect(organization.rows).toEqual([
      {
        id: result.organizationId,
        name: "Northwind Support",
        slug: slugs.created,
      },
    ]);

    const memberships = await postgres.query<{
      organization_id: string;
      user_id: string;
      role: string;
      status: string;
    }>(
      `select organization_id, user_id, role, status
         from public.memberships where organization_id = $1`,
      [result.organizationId],
    );
    expect(memberships.rows).toEqual([
      {
        organization_id: result.organizationId,
        user_id: ids.creator,
        role: "owner",
        status: "active",
      },
    ]);

    const history = await postgres.query<{
      slug: string;
      organization_id: string;
    }>(
      "select slug, organization_id from public.organization_slugs where slug = $1",
      [slugs.created],
    );
    expect(history.rows).toEqual([
      { slug: slugs.created, organization_id: result.organizationId },
    ]);

    const audit = await postgres.query<{
      organization_id: string;
      actor_user_id: string;
      actor_type: string;
      entity_type: string;
      entity_id: string;
      event_type: string;
      payload: Record<string, unknown>;
    }>(
      `select organization_id, actor_user_id, actor_type, entity_type, entity_id,
              event_type, payload
         from public.audit_events where organization_id = $1`,
      [result.organizationId],
    );
    expect(audit.rows).toEqual([
      {
        organization_id: result.organizationId,
        actor_user_id: ids.creator,
        actor_type: "user",
        entity_type: "organization",
        entity_id: result.organizationId,
        event_type: "organization.created",
        payload: { name: "Northwind Support", slug: slugs.created },
      },
    ]);
  });

  it("leaves no rows behind when a historical slug collision rolls the transaction back", async () => {
    await expect(
      createOrganization(claimsFor(ids.creator), {
        name: "Collision",
        slug: slugs.historical,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await countsFor(slugs.historical)).toEqual({
      organizations: 0,
      slugs: 1,
      memberships: 0,
      audits: 0,
    });

    const seeded = await postgres.query<{ organization_id: string }>(
      "select organization_id from public.organization_slugs where slug = $1",
      [slugs.historical],
    );
    expect(seeded.rows).toEqual([{ organization_id: ids.seededOrg }]);
  });

  it("maps a duplicate current slug to a slug ConflictError and keeps the first organisation", async () => {
    await createOrganization(claimsFor(ids.creator), {
      name: "First",
      slug: slugs.duplicate,
    });

    await expect(
      createOrganization(claimsFor(ids.creator), {
        name: "Second",
        slug: slugs.duplicate,
      }),
    ).rejects.toMatchObject({ name: "ConflictError", message: "slug" });

    expect(await countsFor(slugs.duplicate)).toEqual({
      organizations: 1,
      slugs: 1,
      memberships: 1,
      audits: 1,
    });

    const names = await postgres.query<{ name: string }>(
      "select name from public.organizations where slug = $1",
      [slugs.duplicate],
    );
    expect(names.rows).toEqual([{ name: "First" }]);
  });

  it("rejects invalid input with ValidationError before it reaches the database", async () => {
    const invalidInputs = [
      { name: "   ", slug: slugs.invalid },
      { name: "Valid", slug: "Not A Slug" },
      { name: "Valid", slug: "login" },
      { name: "a".repeat(81), slug: slugs.invalid },
    ];

    for (const input of invalidInputs) {
      await expect(
        createOrganization(claimsFor(ids.creator), input),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    expect(await countsFor(slugs.invalid)).toEqual({
      organizations: 0,
      slugs: 0,
      memberships: 0,
      audits: 0,
    });
  });

  it("rejects absent claims with UnauthenticatedError", async () => {
    await expect(
      createOrganization(null, { name: "No Session", slug: slugs.invalid }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    expect(await countsFor(slugs.invalid)).toEqual({
      organizations: 0,
      slugs: 0,
      memberships: 0,
      audits: 0,
    });
  });

  it("rejects a malformed subject as unauthenticated and writes nothing", async () => {
    const malformed = { sub: "not-a-uuid", claims: { sub: "not-a-uuid" } };

    // current_user_id() returns null for a non-uuid claim, so the definer
    // raises 28000 and the mutation maps it to UnauthenticatedError.
    await expect(
      createOrganization(malformed, {
        name: "Malformed Subject",
        slug: slugs.invalid,
      }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    expect(await countsFor(slugs.invalid)).toEqual({
      organizations: 0,
      slugs: 0,
      memberships: 0,
      audits: 0,
    });
  });
});
