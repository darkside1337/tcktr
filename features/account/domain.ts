// Browser-safe: no server-only, database or Node imports.
export const DELETED_DISPLAY_NAME = "Deleted User";
export const ACCOUNT_DELETED_LOGIN_REASON = "account-deleted";

export type AccountDeletionIncompleteParams = Record<string, string | number>;

export type AccountDeletionIncompleteInput =
  string | { code?: string; params?: AccountDeletionIncompleteParams };

// P-7 committed the profile anonymisation, but removing the Auth identity
// failed. The account is not usable and not fully deleted; only the identity
// removal is left to retry. `code` is stable for the action's message map; the
// English message stays an internal diagnostic.
export class AccountDeletionIncompleteError extends Error {
  readonly code: string;
  readonly params: AccountDeletionIncompleteParams;

  constructor(input?: AccountDeletionIncompleteInput) {
    const message =
      typeof input === "string"
        ? input
        : "The profile was deleted, but the sign-in could not be removed.";
    super(message);
    this.name = "AccountDeletionIncompleteError";
    this.code =
      typeof input === "object" && input?.code
        ? input.code
        : "deletion_incomplete";
    this.params = typeof input === "object" && input.params ? input.params : {};
  }
}

// The version query changes whenever the stored object changes, so a replaced
// avatar gets a new URL and clients re-fetch instead of reusing the old image.
export function versionedAvatarUrl(
  profileId: string,
  avatarPath: string,
): string {
  return `/api/avatars/${profileId}?v=${encodeURIComponent(avatarPath)}`;
}

export function matchesDeletionConfirmation(
  typed: string,
  email: string,
): boolean {
  return email.length > 0 && typed === email;
}
