import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { getVerifiedClaims } from "@/lib/auth/server";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";

export type ResolvedOrganization = {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  membership: {
    role: OrganizationRole;
    status: MembershipStatus;
  };
  // The slug the request used. When it differs from organization.slug, the
  // caller redirects to the canonical address (ORG-11).
  requestedSlug: string;
};

type TenantRow = {
  id: string;
  name: string;
  slug: string;
  role: string;
  status: string;
};

// Presentation only. The organisation layout uses this to choose its shell;
// pages and mutations re-verify membership and capability independently
// (ADR-0015, SPEC §4.4.4).
export async function resolveOrganizationForClaims(
  verifiedClaims: VerifiedClaims | null,
  slug: string,
): Promise<ResolvedOrganization | null> {
  if (!verifiedClaims) {
    return null;
  }

  const rows = await withUserTransaction(verifiedClaims, (tx) =>
    tx.execute<TenantRow>(
      sql`select o.id, o.name, o.slug, m.role, m.status
            from public.organizations o
            join public.memberships m
              on m.organization_id = o.id
             and m.user_id = (select private.current_user_id())
             and m.status = 'active'
           where o.slug = ${slug}
              or exists (
                select 1
                  from public.organization_slugs s
                 where s.slug = ${slug}
                   and s.organization_id = o.id
              )
           limit 1`,
      "objects",
    ),
  );

  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    organization: { id: row.id, name: row.name, slug: row.slug },
    membership: {
      role: row.role as OrganizationRole,
      status: row.status as MembershipStatus,
    },
    requestedSlug: slug,
  };
}

// Memoised per request for presentation reads only (the layout shell and
// pages such as the tickets queue that reuse it). Feature queries and
// mutations still re-verify membership and capability independently under RLS
// (ADR-0015).
export const resolveOrganization = cache(
  async (slug: string): Promise<ResolvedOrganization | null> => {
    return resolveOrganizationForClaims(await getVerifiedClaims(), slug);
  },
);
