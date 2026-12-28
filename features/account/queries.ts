import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";
import { versionedAvatarUrl } from "./domain";

export type AccountMembership = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: OrganizationRole;
  status: MembershipStatus; // runtime always "active"
};
export type AccountOverview = {
  profileId: string;
  displayName: string;
  avatarPath: string | null;
  avatarUrl: string | null; // versioned `/api/avatars/${profileId}?v=...` when avatarPath exists, else null
  isDeleted: boolean; // true when only the Auth identity is left to delete
  memberships: AccountMembership[];
  activeOwnedOrganizationNames: string[]; // sorted by name, id
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ProfileRow = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  is_deleted: boolean;
};

type MembershipRow = {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  role: string;
  status: string;
};

export async function getAccountOverviewForClaims(
  verifiedClaims: VerifiedClaims | null,
): Promise<AccountOverview | null> {
  if (!verifiedClaims) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const profiles = await tx.execute<ProfileRow>(
      sql`select p.id, p.display_name, p.avatar_path, p.is_deleted
            from public.profiles p
           where p.id = (select private.current_user_id())
           limit 1`,
      "objects",
    );
    const profile = profiles[0];
    if (!profile) {
      return null;
    }

    const rows = await tx.execute<MembershipRow>(
      sql`select m.organization_id,
                 o.name as organization_name,
                 o.slug as organization_slug,
                 m.role,
                 m.status
            from public.memberships m
            join public.organizations o on o.id = m.organization_id
           where m.user_id = (select private.current_user_id())
             and m.status = 'active'
           order by o.name asc, o.id asc`,
      "objects",
    );

    const memberships: AccountMembership[] = rows.map((row) => ({
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      organizationSlug: row.organization_slug,
      role: row.role as OrganizationRole,
      status: row.status as MembershipStatus,
    }));
    const activeOwnedOrganizationNames = memberships
      .filter((membership) => membership.role === "owner")
      .map((membership) => membership.organizationName);

    return {
      profileId: profile.id,
      displayName: profile.display_name,
      avatarPath: profile.avatar_path,
      avatarUrl: profile.avatar_path
        ? versionedAvatarUrl(profile.id, profile.avatar_path)
        : null,
      isDeleted: profile.is_deleted,
      memberships,
      activeOwnedOrganizationNames,
    };
  });
}

// RLS-scoped profile read for GET /api/avatars/[userId]; null when profile is not visible or has no avatar.
export async function getVisibleAvatarPathForClaims(
  verifiedClaims: VerifiedClaims | null,
  profileId: string,
): Promise<string | null> {
  if (!verifiedClaims || !UUID_PATTERN.test(profileId)) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<{ avatar_path: string | null }>(
      sql`select p.avatar_path
            from public.profiles p
           where p.id = ${profileId}::uuid
             and p.avatar_path is not null
           limit 1`,
      "objects",
    );
    return rows[0]?.avatar_path ?? null;
  });
}
