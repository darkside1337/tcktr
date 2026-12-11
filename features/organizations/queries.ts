import "server-only";
import { sql } from "drizzle-orm";
import { getVerifiedClaims } from "../../lib/auth/server";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import type { OrganizationRole } from "../../lib/permissions/roles";

export type OrganizationListEntry = {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
};

type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  role: string;
};

// RLS already limits organizations to the viewer's active memberships; the
// explicit predicates keep a staff member's visibility from widening this to
// every colleague's membership row.
export async function listOrganizationsForClaims(
  verifiedClaims: VerifiedClaims | null,
): Promise<OrganizationListEntry[]> {
  if (!verifiedClaims) {
    return [];
  }

  const rows = await withUserTransaction(verifiedClaims, (tx) =>
    tx.execute<OrganizationRow>(
      sql`select o.id, o.name, o.slug, m.role
            from public.organizations o
            join public.memberships m
              on m.organization_id = o.id
             and m.user_id = (select private.current_user_id())
             and m.status = 'active'
           order by o.name asc, o.id asc`,
      "objects",
    ),
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role as OrganizationRole,
  }));
}

export async function listOrganizationsForUser(): Promise<
  OrganizationListEntry[]
> {
  return listOrganizationsForClaims(await getVerifiedClaims());
}
