// Role vocabulary and predicates. The capability matrix itself is owned by
// SPEC §7.2.1 and lands with the slice that consumes it; these helpers only
// name the role groupings every consumer shares.

import type { MessageKey } from "@/lib/i18n/message-key";

export const ORGANIZATION_ROLES = [
  "owner",
  "admin",
  "agent",
  "customer",
] as const;

export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

// The single display name for each role. Consumers render this; they never
// keep their own copy of the mapping.
export const ROLE_LABELS: Record<OrganizationRole, string> = {
  owner: "Owner",
  admin: "Admin",
  agent: "Agent",
  customer: "Customer",
};

// Catalog keys for the same vocabulary, for screens that render translated
// roles. ROLE_LABELS stays for screens whose slice has not landed yet.
export const ROLE_LABEL_KEYS: Record<OrganizationRole, MessageKey> = {
  owner: "Common.roles.owner",
  admin: "Common.roles.admin",
  agent: "Common.roles.agent",
  customer: "Common.roles.customer",
};

export const STAFF_ROLES = ["owner", "admin", "agent"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const ADMINISTRATOR_ROLES = ["owner", "admin"] as const;

export type AdministratorRole = (typeof ADMINISTRATOR_ROLES)[number];

export type OwnerRole = "owner";

export const MEMBERSHIP_STATUSES = [
  "active",
  "suspended",
  "removed",
  "deleted_user",
] as const;

export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

function isOneOf<T extends string>(
  values: readonly T[],
  value: unknown,
): value is T {
  return (
    typeof value === "string" && (values as readonly string[]).includes(value)
  );
}

export function isOrganizationRole(value: unknown): value is OrganizationRole {
  return isOneOf(ORGANIZATION_ROLES, value);
}

export function isStaffRole(value: unknown): value is StaffRole {
  return isOneOf(STAFF_ROLES, value);
}

export function isAdministratorRole(
  value: unknown,
): value is AdministratorRole {
  return isOneOf(ADMINISTRATOR_ROLES, value);
}

export function isOwnerRole(value: unknown): value is OwnerRole {
  return value === "owner";
}
