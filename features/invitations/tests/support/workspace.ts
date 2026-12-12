import type pg from "pg";

// The workspace every invitation integration test starts from: seven profiles,
// two organisations and six memberships. Each file passes its own id prefixes
// so parallel files never share rows.

export type InvitationWorkspaceIds = {
  owner: string;
  admin: string;
  agent: string;
  customer: string;
  suspended: string;
  nonmember: string;
  otherOwner: string;
  orgA: string;
  orgB: string;
};

export type InvitationWorkspacePrefixes = {
  users: string;
  organizations: string;
};

export type InvitationWorkspaceSeed = {
  profileDisplayName: string;
  ownerDisplayName?: string;
  organizationNames: readonly [string, string];
  organizationSlugs: readonly [string, string];
};

function id(prefix: string, index: number): string {
  return `${prefix}-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

export function invitationWorkspaceIds(
  prefixes: InvitationWorkspacePrefixes,
): InvitationWorkspaceIds {
  return {
    owner: id(prefixes.users, 1),
    admin: id(prefixes.users, 2),
    agent: id(prefixes.users, 3),
    customer: id(prefixes.users, 4),
    suspended: id(prefixes.users, 5),
    nonmember: id(prefixes.users, 6),
    otherOwner: id(prefixes.users, 7),
    orgA: id(prefixes.organizations, 1),
    orgB: id(prefixes.organizations, 2),
  };
}

export function fixtureProfileIds(
  ids: InvitationWorkspaceIds,
): readonly string[] {
  return [
    ids.owner,
    ids.admin,
    ids.agent,
    ids.customer,
    ids.suspended,
    ids.nonmember,
    ids.otherOwner,
  ];
}

export async function seedInvitationWorkspace(
  postgres: pg.Client,
  ids: InvitationWorkspaceIds,
  seed: InvitationWorkspaceSeed,
): Promise<void> {
  await postgres.query(
    `insert into public.profiles (id, display_name)
     select unnest($1::uuid[]), $2`,
    [[...fixtureProfileIds(ids)], seed.profileDisplayName],
  );
  if (seed.ownerDisplayName !== undefined) {
    await postgres.query(
      "update public.profiles set display_name = $2 where id = $1",
      [ids.owner, seed.ownerDisplayName],
    );
  }
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, $3, $5),
       ($2, $4, $6)`,
    [
      ids.orgA,
      ids.orgB,
      seed.organizationNames[0],
      seed.organizationNames[1],
      seed.organizationSlugs[0],
      seed.organizationSlugs[1],
    ],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($3, $1),
       ($4, $2)`,
    [ids.orgA, ids.orgB, seed.organizationSlugs[0], seed.organizationSlugs[1]],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'admin', 'active'),
       ($1, $5, 'agent', 'active'),
       ($1, $6, 'customer', 'active'),
       ($1, $7, 'admin', 'suspended'),
       ($2, $8, 'owner', 'active')`,
    [
      ids.orgA,
      ids.orgB,
      ids.owner,
      ids.admin,
      ids.agent,
      ids.customer,
      ids.suspended,
      ids.otherOwner,
    ],
  );
}
