import "server-only";
import type {
  MembershipStatus,
  OrganizationRole,
} from "../../lib/permissions/roles";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import type { UpdateMemberRoleInput, UpdateMemberStatusInput } from "./schemas";

export type ChangedMember = {
  membershipId: string;
  userId: string;
  displayName: string;
  role: OrganizationRole;
  status: MembershipStatus;
};
// Errors: UnauthenticatedError; ValidationError; ForbiddenError (non-admin/owner target); NotFoundError;
// ConflictError("member_changed") on stale expectedRole/expectedStatus or zero-row CAS.
export async function updateMemberRole(
  verifiedClaims: VerifiedClaims | null,
  input: UpdateMemberRoleInput,
): Promise<ChangedMember> {
  void verifiedClaims;
  void input;
  throw new Error("not implemented");
}
export async function updateMemberStatus(
  verifiedClaims: VerifiedClaims | null,
  input: UpdateMemberStatusInput,
): Promise<ChangedMember> {
  void verifiedClaims;
  void input;
  throw new Error("not implemented");
}
