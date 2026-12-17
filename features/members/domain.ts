import type { MembershipFacts } from "../../lib/permissions/matrix";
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
export function canManageMembers(actor: MembershipFacts): boolean {
  void actor;
  throw new Error("not implemented");
}
export function isMemberStatusTransitionAllowed(
  from: MembershipStatus,
  action: MemberStatusAction,
): boolean {
  void from;
  void action;
  throw new Error("not implemented");
}
export function canChangeMemberRole(
  actor: MembershipFacts,
  target: { role: OrganizationRole; status: MembershipStatus },
): boolean {
  void actor;
  void target;
  throw new Error("not implemented");
}
export function canChangeMemberStatus(
  actor: MembershipFacts,
  target: { role: OrganizationRole; status: MembershipStatus },
  action: MemberStatusAction,
): boolean {
  void actor;
  void target;
  void action;
  throw new Error("not implemented");
}
