import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import type {
  MembershipStatus,
  OrganizationRole,
} from "../../lib/permissions/roles";
import type { InvitationRole, ViewerMembership } from "./domain/invitation";
import { hashInvitationToken } from "./domain/token";

export type InvitationListEntry = {
  id: string;
  email: string;
  role: InvitationRole;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  inviterDisplayName: string;
};

export type InvitationPreview = {
  invitationId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  email: string;
  role: InvitationRole;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};

type InvitationListRow = {
  id: string;
  email: string;
  role: string;
  expires_at: Date | string;
  accepted_at: Date | string | null;
  revoked_at: Date | string | null;
  created_at: Date | string;
  inviter_display_name: string;
};

type PreviewRow = {
  invitation_id: string;
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  email: string;
  role: string;
  expires_at: Date | string;
  accepted_at: Date | string | null;
  revoked_at: Date | string | null;
};

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

function isoOrNull(value: Date | string | null): string | null {
  return value === null ? null : iso(value);
}

// The page re-verifies the role before rendering; this check keeps the query
// itself from relying on the page (ADR-0015) and matches the RLS predicate.
export async function isActiveAdministrator(
  tx: DbTransaction,
  organizationId: string,
): Promise<boolean> {
  const rows = await tx.execute<{ allowed: boolean }>(
    sql`select private.is_active_admin_or_owner(${organizationId}) as allowed`,
    "objects",
  );
  return rows[0]?.allowed === true;
}

// P-14 has no pagination, so this reads the whole list. RLS is owner/admin only
// and the organisation predicate is explicit; token_hash is never selected.
export async function listInvitationsForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<InvitationListEntry[]> {
  if (!verifiedClaims) {
    return [];
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    if (!(await isActiveAdministrator(tx, organizationId))) {
      return [];
    }

    const rows = await tx.execute<InvitationListRow>(
      sql`select i.id,
                 i.email,
                 i.role,
                 i.expires_at,
                 i.accepted_at,
                 i.revoked_at,
                 i.created_at,
                 p.display_name as inviter_display_name
            from public.invitations i
            join public.profiles p on p.id = i.invited_by
           where i.organization_id = ${organizationId}
           order by i.created_at desc, i.id desc`,
      "objects",
    );

    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role as InvitationRole,
      expiresAt: iso(row.expires_at),
      acceptedAt: isoOrNull(row.accepted_at),
      revokedAt: isoOrNull(row.revoked_at),
      createdAt: iso(row.created_at),
      inviterDisplayName: row.inviter_display_name,
    }));
  });
}

// Same capability and organisation scope as the list, without selecting rows.
export async function countInvitationsForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<number> {
  if (!verifiedClaims) {
    return 0;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    if (!(await isActiveAdministrator(tx, organizationId))) {
      return 0;
    }

    const rows = await tx.execute<{ total: string }>(
      sql`select count(*)::text as total
            from public.invitations
           where organization_id = ${organizationId}`,
      "objects",
    );

    return Number(rows[0]?.total ?? 0);
  });
}

// P-11 by bearer token: no claims and no membership. The private definer is
// the only read path for an invitee; an unknown token yields zero rows.
export async function getInvitationPreview(
  token: string,
): Promise<InvitationPreview | null> {
  const tokenHash = hashInvitationToken(token);
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<PreviewRow>(
      sql`select * from private.preview_invitation(${tokenHash})`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    invitationId: row.invitation_id,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    organizationSlug: row.organization_slug,
    email: row.email,
    role: row.role as InvitationRole,
    expiresAt: iso(row.expires_at),
    acceptedAt: isoOrNull(row.accepted_at),
    revokedAt: isoOrNull(row.revoked_at),
  };
}

// P-06's own membership, including non-active rows. RLS allows a member to read
// their own membership; no other member is returned.
export async function getViewerMembershipForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
): Promise<ViewerMembership | null> {
  if (!verifiedClaims) {
    return null;
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<{ role: string; status: string }>(
      sql`select role, status
            from public.memberships
           where organization_id = ${organizationId}
             and user_id = (select private.current_user_id())`,
      "objects",
    );
    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      role: row.role as OrganizationRole,
      status: row.status as MembershipStatus,
    };
  });
}
