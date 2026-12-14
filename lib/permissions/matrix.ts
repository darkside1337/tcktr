// Browser-safe: no server-only, DB or Node imports.
import {
  isStaffRole,
  type MembershipStatus,
  type OrganizationRole,
} from "./roles";

export type CapabilityId =
  | "read_organization"
  | "view_members"
  | "manage_organization_settings"
  | "manage_members"
  | "transfer_or_leave_organization"
  | "view_tickets"
  | "create_ticket"
  | "assign_tickets"
  | "change_ticket_status"
  | "change_ticket_priority"
  | "post_public_reply"
  | "write_internal_notes"
  | "view_ticket_history"
  | "view_organization_audit_log"
  | "read_own_notifications"
  | "mark_own_notifications_read"
  | "update_own_profile"
  | "resend_or_cancel_invitations"
  | "delete_own_account";

export type CapabilityCell =
  | "no"
  | "yes"
  | "all"
  | "own"
  | "any-active-staff"
  | "self-only"
  | "transition-matrix"
  | "reply-reopen-only"
  | "full"
  | "public-status"
  | "blocked";

export type CapabilityMatrix = Record<
  CapabilityId,
  Record<OrganizationRole, CapabilityCell>
>;

export const CAPABILITY_MATRIX: CapabilityMatrix = {
  read_organization: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  view_members: { owner: "yes", admin: "yes", agent: "yes", customer: "no" },
  manage_organization_settings: {
    owner: "yes",
    admin: "yes",
    agent: "no",
    customer: "no",
  },
  manage_members: { owner: "yes", admin: "yes", agent: "no", customer: "no" },
  transfer_or_leave_organization: {
    owner: "no",
    admin: "no",
    agent: "no",
    customer: "no",
  },
  view_tickets: { owner: "all", admin: "all", agent: "all", customer: "own" },
  create_ticket: { owner: "no", admin: "no", agent: "no", customer: "yes" },
  assign_tickets: {
    owner: "any-active-staff",
    admin: "any-active-staff",
    agent: "self-only",
    customer: "no",
  },
  change_ticket_status: {
    owner: "transition-matrix",
    admin: "transition-matrix",
    agent: "transition-matrix",
    customer: "reply-reopen-only",
  },
  change_ticket_priority: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "no",
  },
  post_public_reply: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "own",
  },
  write_internal_notes: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "no",
  },
  view_ticket_history: {
    owner: "full",
    admin: "full",
    agent: "full",
    customer: "public-status",
  },
  view_organization_audit_log: {
    owner: "yes",
    admin: "yes",
    agent: "no",
    customer: "no",
  },
  read_own_notifications: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  mark_own_notifications_read: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  update_own_profile: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  resend_or_cancel_invitations: {
    owner: "yes",
    admin: "yes",
    agent: "no",
    customer: "no",
  },
  delete_own_account: {
    owner: "blocked",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
};

export type MembershipFacts = {
  role: OrganizationRole;
  status: MembershipStatus;
};

// The single target-eligibility predicate shared by the operation and tests.
export function isEligibleAssignee(member: MembershipFacts): boolean {
  return true; // stub — P2 implements active staff only; this is the domain-seam red
}

// Actor/current/target authorization only; target eligibility is isEligibleAssignee.
export function canChangeAssignee(input: {
  actor: MembershipFacts & { userId: string };
  currentAssigneeUserId: string | null;
  targetAssigneeUserId: string | null;
}): boolean {
  if (!isEligibleAssignee(input.actor)) return false;
  const scope = CAPABILITY_MATRIX.assign_tickets[input.actor.role];
  if (scope === "any-active-staff") return true;
  if (scope !== "self-only") return false;
  if (
    input.currentAssigneeUserId !== null &&
    input.currentAssigneeUserId !== input.actor.userId
  ) {
    return false;
  }
  return (
    input.targetAssigneeUserId === null ||
    input.targetAssigneeUserId === input.actor.userId
  );
}
