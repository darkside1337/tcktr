import "server-only";
import type {
  MembershipStatus,
  OrganizationRole,
} from "../../lib/permissions/roles";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import type { MemberListFilters } from "./schemas";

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
// null for unauthenticated or non-active-staff callers; RLS remains the read boundary.
export async function listMembersForClaims(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  filters: MemberListFilters,
): Promise<MemberListPage | null> {
  void verifiedClaims;
  void organizationId;
  void filters;
  throw new Error("not implemented");
}
