import {
  CAPABILITY_MATRIX,
  type MembershipFacts,
} from "../../lib/permissions/matrix";
import type {
  MembershipStatus,
  OrganizationRole,
} from "../../lib/permissions/roles";

export const MEMBER_STATUS_LABELS: Record<MembershipStatus, string> = {
  active: "Active",
  suspended: "Suspended",
  removed: "Removed",
  deleted_user: "Deleted",
};
export type MemberStatusAction = "suspend" | "remove" | "reactivate";

function isActiveOwner(target: {
  role: OrganizationRole;
  status: MembershipStatus;
}): boolean {
  return target.role === "owner" && target.status === "active";
}

export function canManageMembers(actor: MembershipFacts): boolean {
  return (
    actor.status === "active" &&
    CAPABILITY_MATRIX.manage_members[actor.role] === "yes"
  );
}

export function isMemberStatusTransitionAllowed(
  from: MembershipStatus,
  action: MemberStatusAction,
): boolean {
  switch (action) {
    case "suspend":
      return from === "active";
    case "remove":
      return from === "active" || from === "suspended";
    case "reactivate":
      return from === "suspended" || from === "removed";
  }
}

export function canChangeMemberRole(
  actor: MembershipFacts,
  target: { role: OrganizationRole; status: MembershipStatus },
): boolean {
  return (
    canManageMembers(actor) &&
    !isActiveOwner(target) &&
    target.status === "active" &&
    (target.role === "admin" || target.role === "agent")
  );
}

export function canChangeMemberStatus(
  actor: MembershipFacts,
  target: { role: OrganizationRole; status: MembershipStatus },
  action: MemberStatusAction,
): boolean {
  return (
    canManageMembers(actor) &&
    !isActiveOwner(target) &&
    isMemberStatusTransitionAllowed(target.status, action)
  );
}
