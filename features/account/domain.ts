// Browser-safe: no server-only, database or Node imports.
export const DELETED_DISPLAY_NAME = "Deleted User";
export const ACCOUNT_DELETED_LOGIN_REASON = "account-deleted";

export type AccountDeletionBlock =
  { blocked: false } | { blocked: true; organizationNames: string[] };

// Sorted input order is preserved; true only when at least one active-owned org name is supplied.
export function accountDeletionBlock(
  activeOwnedOrganizationNames: readonly string[],
): AccountDeletionBlock {
  void activeOwnedOrganizationNames;
  throw new Error("not implemented");
}

export function matchesDeletionConfirmation(
  typed: string,
  email: string,
): boolean {
  void typed;
  void email;
  throw new Error("not implemented");
}
