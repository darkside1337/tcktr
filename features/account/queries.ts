import "server-only";
import type {
  MembershipStatus,
  OrganizationRole,
} from "../../lib/permissions/roles";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";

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
  avatarUrl: string | null; // `/api/avatars/${profileId}` when avatarPath exists, else null
  memberships: AccountMembership[];
  activeOwnedOrganizationNames: string[]; // sorted by name, id
};

export async function getAccountOverviewForClaims(
  verifiedClaims: VerifiedClaims | null,
): Promise<AccountOverview | null> {
  void verifiedClaims;
  throw new Error("not implemented");
}

// RLS-scoped profile read for GET /api/avatars/[userId]; null when profile is not visible or has no avatar.
export async function getVisibleAvatarPathForClaims(
  verifiedClaims: VerifiedClaims | null,
  profileId: string,
): Promise<string | null> {
  void verifiedClaims;
  void profileId;
  throw new Error("not implemented");
}
