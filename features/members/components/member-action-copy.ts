import type {
  MembershipStatus,
  OrganizationRole,
} from "../../../lib/permissions/roles";

export type MemberActionTarget = {
  membershipId: string;
  displayName: string;
  role: OrganizationRole;
  status: MembershipStatus;
};

export type MemberActionKind =
  | { type: "role"; role: "admin" | "agent" }
  | { type: "status"; action: "suspend" | "remove" | "reactivate" };

export type MemberActionPrompt = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
};

export type MemberSuccessMessage =
  "role_changed" | "suspended" | "removed" | "reactivated";

export const OWNER_PROTECTION_COPY =
  "The owner cannot be removed, suspended, or demoted.";

export const REMOVED_RESTORE_COPY =
  "Inviting the address again restores the record.";

export const MEMBER_CHANGED_CONFLICT = {
  title: "This changed while you were working",
  body: "A teammate updated this member after you loaded the page. Review the latest before changing access.",
  action: "Review the latest",
} as const;

export function memberActionPrompt(
  target: MemberActionTarget,
  action: MemberActionKind,
): MemberActionPrompt {
  const name = target.displayName;

  if (action.type === "role") {
    if (action.role === "admin") {
      return {
        title: `Change ${name}'s role?`,
        description: `${name} becomes an admin. Admins can manage members, invitations, settings and the audit log, and assign any active staff.`,
        confirmLabel: "Change to admin",
        destructive: false,
      };
    }

    return {
      title: `Change ${name}'s role?`,
      description:
        "Agents see the queue and the staff list. They cannot invite, manage members, open settings or read the audit log.",
      confirmLabel: "Change to agent",
      destructive: false,
    };
  }

  switch (action.action) {
    case "suspend":
      return {
        title: `Suspend ${name}?`,
        description: `${name} loses access immediately. Assigned open tickets become unassigned. History and past replies stay.`,
        confirmLabel: "Suspend member",
        destructive: true,
      };
    case "remove":
      return {
        title: `Remove ${name}?`,
        description: `${name} loses access immediately. Assigned tickets become unassigned. History and past replies stay. Inviting their email address again restores the record.`,
        confirmLabel: `Remove ${name}`,
        destructive: true,
      };
    case "reactivate":
      return {
        title: `Reactivate ${name}?`,
        description: `${name} regains access immediately. Their history and past replies are unchanged.`,
        confirmLabel: "Reactivate member",
        destructive: false,
      };
  }
}

export function memberSuccessNotice(
  message: MemberSuccessMessage,
  member: { displayName: string; role: OrganizationRole },
): { title: string; body: string } {
  const name = member.displayName;

  switch (message) {
    case "role_changed":
      return {
        title: "Role changed",
        body: `${name} is now an ${member.role === "admin" ? "admin" : "agent"}. The change is in the audit log.`,
      };
    case "suspended":
      return {
        title: "Member suspended",
        body: `${name} no longer has access. Assigned open tickets are unassigned; history and past replies stay.`,
      };
    case "removed":
      return {
        title: "Member removed",
        body: `${name} no longer has access. Assigned tickets are unassigned; history and past replies stay.`,
      };
    case "reactivated":
      return {
        title: "Member reactivated",
        body: `${name} now has access again. Their history and past replies are unchanged.`,
      };
  }
}
