// Browser-safe: no server-only, database or Node imports.
export const DELETED_DISPLAY_NAME = "Deleted User";
export const ACCOUNT_DELETED_LOGIN_REASON = "account-deleted";

// P-7 committed the profile anonymisation, but removing the Auth identity
// failed. The account is not usable and not fully deleted; only the identity
// removal is left to retry.
export class AccountDeletionIncompleteError extends Error {
  constructor(
    message = "The profile was deleted, but the sign-in could not be removed.",
  ) {
    super(message);
    this.name = "AccountDeletionIncompleteError";
  }
}

export type AccountDeletionBlock =
  { blocked: false } | { blocked: true; organizationNames: string[] };

// Sorted input order is preserved; true only when at least one active-owned org name is supplied.
export function accountDeletionBlock(
  activeOwnedOrganizationNames: readonly string[],
): AccountDeletionBlock {
  if (activeOwnedOrganizationNames.length === 0) {
    return { blocked: false };
  }
  return {
    blocked: true,
    organizationNames: [...activeOwnedOrganizationNames],
  };
}

export function matchesDeletionConfirmation(
  typed: string,
  email: string,
): boolean {
  return email.length > 0 && typed === email;
}
