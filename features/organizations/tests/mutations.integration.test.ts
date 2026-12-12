import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPool } from "../../../lib/db/client";
import type { VerifiedClaims } from "../../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";
import { resolveOrganizationForClaims } from "../../../lib/tenant/resolve-organization";
import { listOrganizationsForClaims } from "../queries";
import { createOrganization, updateOrganization } from "../mutations";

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
  admin: "91000000-0000-4000-8000-000000000004",
  agent: "91000000-0000-4000-8000-000000000005",
  customer: "91000000-0000-4000-8000-000000000006",
  nonmember: "91000000-0000-4000-8000-000000000007",
  seededOrg: "9a100000-0000-4000-8000-000000000001",
  updateOrg: "9a100000-0000-4000-8000-000000000002",
  otherOrg: "9a100000-0000-4000-8000-000000000003",
} as const;

const profileIds = [
  ids.creator,
  ids.otherOwner,
  ids.suspended,
  ids.admin,
  ids.agent,
  ids.customer,
  ids.nonmember,
] as const;

const slugs = {
  created: "p3-created-org",
  historical: "p3-historical-org",
  seeded: "p3-seeded-org",
  duplicate: "p3-duplicate-org",
  invalid: "p3-invalid-org",
  update: "p3-update-org",
  updateRenamedOwner: "p3-update-renamed-owner",
  updateRenamedAdmin: "p3-update-renamed-admin",
  updateMid: "p3-update-mid",
  other: "p3-update-other",
  otherHistorical: "p3-update-other-old",
} as const;

const createdSlugs = [
  slugs.created,
  slugs.historical,
  slugs.duplicate,
  slugs.invalid,
] as const;

// Organisations created through createOrganization get a generated id, so
// cleanup tracks the ids: a renamed organisation is found by neither its
// original slug nor its old history rows.
const trackedOrganizationIds = new Set<string>();

let postgres: pg.Client;

function claimsFor(sub: string): VerifiedClaims {
  return { sub, claims: { sub, role: "authenticated" } };
}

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

async function deleteOrganizations(organizationIds: readonly string[]) {
  if (organizationIds.length === 0) {
    return;
  }

  await deleteAuditEvents(
    `delete from public.audit_events
       where organization_id = any($1::uuid[])`,
    [organizationIds],
  );
  await postgres.query(
    `delete from public.memberships
       where organization_id = any($1::uuid[])`,
    [organizationIds],
  );
  await postgres.query(
    `delete from public.organization_slugs
       where organization_id = any($1::uuid[])`,
    [organizationIds],
  );
  await postgres.query(
    `delete from public.organizations where id = any($1::uuid[])`,
    [organizationIds],
  );
}

async function cleanKnownFixtures() {
  await deleteOrganizations([
    ...trackedOrganizationIds,
    ids.seededOrg,
    ids.updateOrg,
    ids.otherOrg,
  ]);
  await postgres.query(
    `delete from public.profiles where id = any($1::uuid[])`,
    [[...profileIds]],
  );
}

async function seedUpdateFixtures() {
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Update Org', $3),
       ($2, 'Other Org', $4)`,
    [ids.updateOrg, ids.otherOrg, slugs.update, slugs.other],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($4, $5),
       ($2, $5)`,
    [
      slugs.update,
      slugs.otherHistorical,
      ids.updateOrg,
      slugs.other,
      ids.otherOrg,
    ],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $2, 'owner', 'active'),
       ($1, $3, 'admin', 'active'),
       ($1, $4, 'agent', 'active'),
       ($1, $5, 'customer', 'active'),
       ($1, $6, 'agent', 'suspended'),
       ($7, $8, 'owner', 'active')`,
    [
      ids.updateOrg,
      ids.creator,
      ids.admin,
      ids.agent,
      ids.customer,
      ids.suspended,
      ids.otherOrg,
      ids.otherOwner,
    ],
  );
}

async function stateFor(organizationId: string) {
  const organization = await postgres.query<{ name: string; slug: string }>(
    "select name, slug from public.organizations where id = $1",
    [organizationId],
  );
  const history = await postgres.query<{ slug: string }>(
    `select slug from public.organization_slugs
       where organization_id = $1 order by slug`,
    [organizationId],
  );

  return {
    organization: organization.rows[0],
    history: history.rows.map((row) => row.slug),
  };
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
  await cleanKnownFixtures();

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Creator'),
       ($2, 'Other Owner'),
       ($3, 'Suspended'),
       ($4, 'Admin'),
       ($5, 'Agent'),
       ($6, 'Customer'),
       ($7, 'Nonmember')`,
    [...profileIds],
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
  await deleteOrganizations([
    ...trackedOrganizationIds,
    ids.updateOrg,
    ids.otherOrg,
  ]);
  trackedOrganizationIds.clear();
  await seedUpdateFixtures();
});

afterAll(async () => {
  await cleanKnownFixtures();
  await postgres?.end();
  await getPool().end();
});

describe("createOrganization", () => {
  it("creates the organisation, sole owner, current slug row and audit event together", async () => {
    const result = await createOrganization(claimsFor(ids.creator), {
      name: "  Northwind Support  ",
      slug: slugs.created,
    });
    trackedOrganizationIds.add(result.organizationId);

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
    const first = await createOrganization(claimsFor(ids.creator), {
      name: "First",
      slug: slugs.duplicate,
    });
    trackedOrganizationIds.add(first.organizationId);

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

describe("updateOrganization", () => {
  it("renames an owner's organisation and changes its slug in one operation", async () => {
    const result = await updateOrganization(
      claimsFor(ids.creator),
      ids.updateOrg,
      { name: "Renamed Owner Org", slug: slugs.updateRenamedOwner },
    );

    expect(result).toEqual({
      organizationId: ids.updateOrg,
      name: "Renamed Owner Org",
      slug: slugs.updateRenamedOwner,
      previousSlug: slugs.update,
      slugChanged: true,
    });

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: {
        name: "Renamed Owner Org",
        slug: slugs.updateRenamedOwner,
      },
      history: [slugs.update, slugs.updateRenamedOwner],
    });

    const oldSlug = await resolveOrganizationForClaims(
      claimsFor(ids.creator),
      slugs.update,
    );
    expect(oldSlug?.organization).toEqual({
      id: ids.updateOrg,
      name: "Renamed Owner Org",
      slug: slugs.updateRenamedOwner,
    });
    expect(oldSlug?.requestedSlug).toBe(slugs.update);

    const newSlug = await resolveOrganizationForClaims(
      claimsFor(ids.creator),
      slugs.updateRenamedOwner,
    );
    expect(newSlug?.organization).toEqual({
      id: ids.updateOrg,
      name: "Renamed Owner Org",
      slug: slugs.updateRenamedOwner,
    });

    expect(await listOrganizationsForClaims(claimsFor(ids.creator))).toEqual([
      {
        id: ids.updateOrg,
        name: "Renamed Owner Org",
        slug: slugs.updateRenamedOwner,
        role: "owner",
      },
    ]);
  });

  it("renames an admin's organisation and changes its slug", async () => {
    const result = await updateOrganization(
      claimsFor(ids.admin),
      ids.updateOrg,
      { name: "Renamed Admin Org", slug: slugs.updateRenamedAdmin },
    );

    expect(result).toEqual({
      organizationId: ids.updateOrg,
      name: "Renamed Admin Org",
      slug: slugs.updateRenamedAdmin,
      previousSlug: slugs.update,
      slugChanged: true,
    });
    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: {
        name: "Renamed Admin Org",
        slug: slugs.updateRenamedAdmin,
      },
      history: [slugs.update, slugs.updateRenamedAdmin],
    });
  });

  it("renames without touching the slug or the history", async () => {
    const result = await updateOrganization(
      claimsFor(ids.creator),
      ids.updateOrg,
      { name: "Name Only Org", slug: slugs.update },
    );

    expect(result).toEqual({
      organizationId: ids.updateOrg,
      name: "Name Only Org",
      slug: slugs.update,
      previousSlug: slugs.update,
      slugChanged: false,
    });
    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Name Only Org", slug: slugs.update },
      history: [slugs.update],
    });
  });

  it("re-adopts the organisation's own historical slug without duplicating the row", async () => {
    await updateOrganization(claimsFor(ids.creator), ids.updateOrg, {
      name: "Mid Org",
      slug: slugs.updateMid,
    });

    const result = await updateOrganization(
      claimsFor(ids.creator),
      ids.updateOrg,
      { name: "Back Org", slug: slugs.update },
    );

    expect(result).toEqual({
      organizationId: ids.updateOrg,
      name: "Back Org",
      slug: slugs.update,
      previousSlug: slugs.updateMid,
      slugChanged: true,
    });
    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Back Org", slug: slugs.update },
      history: [slugs.updateMid, slugs.update],
    });
  });

  it("rejects another organisation's current slug and changes nothing", async () => {
    await expect(
      updateOrganization(claimsFor(ids.creator), ids.updateOrg, {
        name: "Taken Current",
        slug: slugs.other,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Update Org", slug: slugs.update },
      history: [slugs.update],
    });
    expect(await stateFor(ids.otherOrg)).toEqual({
      organization: { name: "Other Org", slug: slugs.other },
      history: [slugs.other, slugs.otherHistorical],
    });
  });

  it("rejects another organisation's historical slug and changes nothing", async () => {
    await expect(
      updateOrganization(claimsFor(ids.creator), ids.updateOrg, {
        name: "Taken History",
        slug: slugs.otherHistorical,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Update Org", slug: slugs.update },
      history: [slugs.update],
    });
    expect(await stateFor(ids.otherOrg)).toEqual({
      organization: { name: "Other Org", slug: slugs.other },
      history: [slugs.other, slugs.otherHistorical],
    });
  });

  it("rejects invalid input or an invalid target with ValidationError", async () => {
    const invalid: Array<[string, { name: string; slug: string }]> = [
      [ids.updateOrg, { name: "   ", slug: slugs.update }],
      [ids.updateOrg, { name: "Valid", slug: "Not A Slug" }],
      [ids.updateOrg, { name: "Valid", slug: "login" }],
      [ids.updateOrg, { name: "a".repeat(81), slug: slugs.update }],
      [ids.updateOrg, { name: "Valid", slug: "a".repeat(65) }],
      ["not-a-uuid", { name: "Valid", slug: slugs.update }],
    ];

    for (const [organizationId, input] of invalid) {
      await expect(
        updateOrganization(claimsFor(ids.creator), organizationId, input),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Update Org", slug: slugs.update },
      history: [slugs.update],
    });
  });

  it("forbids an agent, customer, suspended member and non-member", async () => {
    for (const sub of [ids.agent, ids.customer, ids.suspended, ids.nonmember]) {
      await expect(
        updateOrganization(claimsFor(sub), ids.updateOrg, {
          name: "Hijack",
          slug: "p3-hijack",
        }),
        sub,
      ).rejects.toBeInstanceOf(ForbiddenError);
    }

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Update Org", slug: slugs.update },
      history: [slugs.update],
    });
  });

  it("rejects absent claims with UnauthenticatedError", async () => {
    await expect(
      updateOrganization(null, ids.updateOrg, {
        name: "No Session",
        slug: "p3-no-session",
      }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Update Org", slug: slugs.update },
      history: [slugs.update],
    });
  });

  it("rejects an empty or malformed subject as unauthenticated", async () => {
    for (const sub of ["", "not-a-uuid"]) {
      await expect(
        updateOrganization({ sub, claims: { sub } }, ids.updateOrg, {
          name: "Malformed Subject",
          slug: "p3-malformed",
        }),
        `sub ${JSON.stringify(sub)}`,
      ).rejects.toBeInstanceOf(UnauthenticatedError);
    }

    expect(await stateFor(ids.updateOrg)).toEqual({
      organization: { name: "Update Org", slug: slugs.update },
      history: [slugs.update],
    });
  });
});
