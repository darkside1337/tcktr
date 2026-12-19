import "server-only";
import { sql, type SQL } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";
import { organizationIdSchema } from "@/features/organizations/schemas";
import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import { MEMBER_PAGE_SIZE, type MemberListFilters } from "./schemas";

export type MemberListEntry = {
  membershipId: string;
  userId: string;
  displayName: string;
  role: OrganizationRole;
  status: MembershipStatus;
  createdAt: string; // memberships.created_at
  profileUpdatedAt: string; // profiles.updated_at ("Last active" record activity)
};
export type MemberListPage = {
  members: MemberListEntry[];
  total: number;
  page: number;
  pageCount: number;
  viewerRole: OrganizationRole;
  viewerUserId: string;
};

type ViewerRow = { id: string; role: string; status: string };
type MemberRow = {
  membership_id: string;
  user_id: string;
  display_name: string;
  is_deleted: boolean;
  role: string;
  status: string;
  created_at: Date | string;
  profile_updated_at: Date | string;
};

function memberWhere(organizationId: string, filters: MemberListFilters): SQL {
  const conditions: SQL[] = [sql`m.organization_id = ${organizationId}::uuid`];

  if (filters.role) {
    conditions.push(sql`m.role = ${filters.role}`);
  }
  if (filters.status) {
    conditions.push(sql`m.status = ${filters.status}`);
  }
  if (filters.q) {
    const escaped = filters.q.replace(/[\\%_]/g, "\\$&");
    const like = `%${escaped}%`;
    conditions.push(sql`p.display_name ilike ${like} escape E'\\\\'`);
  }

  return sql.join(conditions, sql` and `);
}

async function viewerFor(
  tx: DbTransaction,
  organizationId: string,
): Promise<ViewerRow | null> {
  const rows = await tx.execute<ViewerRow>(
    sql`select m.user_id::text as id, m.role, m.status
          from public.memberships m
         where m.organization_id = ${organizationId}::uuid
           and m.user_id = (select private.current_user_id())
         limit 1`,
    "objects",
  );
  const row = rows[0];
  if (
    !row ||
    row.status !== "active" ||
    (row.role !== "owner" && row.role !== "admin" && row.role !== "agent")
  ) {
    return null;
  }
  return row;
}

export async function listMembersForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: MemberListFilters,
): Promise<MemberListPage | null> {
  if (!verifiedClaims) {
    return null;
  }
  const parsedOrganization = organizationIdSchema.safeParse(organizationId);
  if (!parsedOrganization.success) {
    return null;
  }
  const page =
    Number.isInteger(filters.page) && filters.page > 0 ? filters.page : 1;

  return withUserTransaction(verifiedClaims, async (tx) => {
    const viewer = await viewerFor(tx, parsedOrganization.data);
    if (!viewer) {
      return null;
    }

    const where = memberWhere(parsedOrganization.data, filters);
    const counted = await tx.execute<{ total: string }>(
      sql`select count(*)::text as total
            from public.memberships m
            join public.profiles p on p.id = m.user_id
           where ${where}`,
      "objects",
    );
    const total = Number(counted[0]?.total ?? 0);
    const pageCount = Math.ceil(total / MEMBER_PAGE_SIZE);
    const offset = (page - 1) * MEMBER_PAGE_SIZE;

    const rows = await tx.execute<MemberRow>(
      sql`select m.id as membership_id,
                 m.user_id,
                 p.display_name,
                 p.is_deleted,
                 m.role,
                 m.status,
                 m.created_at,
                 p.updated_at as profile_updated_at
            from public.memberships m
            join public.profiles p on p.id = m.user_id
           where ${where}
           order by (m.role = 'owner' and m.status = 'active') desc,
                    p.display_name asc,
                    m.user_id asc
           limit ${MEMBER_PAGE_SIZE} offset ${offset}`,
      "objects",
    );

    return {
      members: rows.map((row) => ({
        membershipId: row.membership_id,
        userId: row.user_id,
        displayName: row.is_deleted ? DELETED_DISPLAY_NAME : row.display_name,
        role: row.role as OrganizationRole,
        status: row.status as MembershipStatus,
        createdAt: new Date(row.created_at).toISOString(),
        profileUpdatedAt: new Date(row.profile_updated_at).toISOString(),
      })),
      total,
      page,
      pageCount,
      viewerRole: viewer.role as OrganizationRole,
      viewerUserId: viewer.id,
    };
  });
}
