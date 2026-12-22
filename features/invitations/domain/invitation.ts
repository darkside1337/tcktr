import type { MessageKey } from "@/lib/i18n/message-key";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";

// Pure invitation vocabulary and decisions. This module is safe to import from
// a Client Component: it has no database, Node or server-only dependency. The
// database definer P-3 remains the authoritative enforcement; these helpers
// choose what the screen renders and what a mutation expects.

export const INVITATION_ROLES = ["admin", "agent", "customer"] as const;

export type InvitationRole = (typeof INVITATION_ROLES)[number];

export const INVITATION_STATUSES = [
  "pending",
  "expired",
  "accepted",
  "revoked",
] as const;

export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

// Catalog keys for the status vocabulary rendered by the invitations table.
export const INVITATION_STATUS_KEYS: Record<InvitationStatus, MessageKey> = {
  pending: "Invitations.status.pending",
  expired: "Invitations.status.expired",
  accepted: "Invitations.status.accepted",
  revoked: "Invitations.status.revoked",
};

export type InvitationFacts = {
  expiresAt: Date | string;
  acceptedAt: Date | string | null;
  revokedAt: Date | string | null;
};

export type ViewerMembership = {
  role: OrganizationRole;
  status: MembershipStatus;
};

// Precedence is accepted > revoked > expired: a row can carry more than one
// timestamp, and the state that consumed the invitation wins. The expiry
// boundary is strict: `expires_at == now` is already unacceptable, matching
// P-3's `expires_at <= now()`.
export function deriveInvitationStatus(
  invitation: InvitationFacts,
  now: Date = new Date(),
): InvitationStatus {
  if (invitation.acceptedAt !== null) {
    return "accepted";
  }
  if (invitation.revokedAt !== null) {
    return "revoked";
  }
  if (new Date(invitation.expiresAt).getTime() <= now.getTime()) {
    return "expired";
  }
  return "pending";
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// The five acceptance conflicts, in the order P-3 can raise them. One entry
// owns each conflict's token and its terminal copy so the page, the action and
// the accept form cannot drift apart. `body` is the server notice; the page and
// form render it beside `title`.
export type AcceptanceOutcomeCode =
  | "expired"
  | "revoked"
  | "already-accepted"
  | "role-conflict"
  | "assigned-tickets";

export type AcceptanceOutcome = {
  conflict: string;
  title: string | ((organizationName: string) => string);
  body: string;
};

export const ACCEPTANCE_OUTCOMES = {
  expired: {
    conflict: "invitation_expired",
    title: "This invitation has expired",
    body: "Invitations last seven days. Ask an administrator to resend it.",
  },
  revoked: {
    conflict: "invitation_revoked",
    title: "This invitation was revoked",
    body: "The link no longer works. Ask an administrator for a new invitation.",
  },
  "already-accepted": {
    conflict: "invitation_already_accepted",
    title: "This invitation was already accepted",
    body: "Each invitation can be used once. Sign in to open your organisation.",
  },
  "role-conflict": {
    conflict: "membership_role_conflict",
    title: (organizationName: string) =>
      `You are already a member of ${organizationName}`,
    body: "Your role cannot be changed by accepting an invitation. Ask an owner or admin to update your membership.",
  },
  "assigned-tickets": {
    conflict: "membership_has_assigned_tickets",
    title: "This membership still has assigned tickets",
    body: "This membership still has assigned tickets. Ask an admin to unassign them before accepting this invitation.",
  },
} as const satisfies Record<AcceptanceOutcomeCode, AcceptanceOutcome>;

export function acceptanceTitle(
  outcome: AcceptanceOutcome,
  organizationName: string,
): string {
  return typeof outcome.title === "function"
    ? outcome.title(organizationName)
    : outcome.title;
}

// Mirrors locked decision 8 and P-3's membership matrix. P-3 enforces it; this
// decides the presentation and never authorizes a write on its own.
export type MembershipTransition =
  | "create"
  | "same-role"
  | "role-conflict"
  | "reactivate"
  | "suspended"
  | "deleted-user";

export function decideMembershipTransition(input: {
  invitedRole: InvitationRole;
  membership: ViewerMembership | null;
}): MembershipTransition {
  const { invitedRole, membership } = input;

  if (membership === null) {
    return "create";
  }

  switch (membership.status) {
    case "active":
      return membership.role === invitedRole ? "same-role" : "role-conflict";
    case "removed":
      return "reactivate";
    case "suspended":
      return "suspended";
    case "deleted_user":
      return "deleted-user";
  }

  throw new Error("unknown membership status");
}
