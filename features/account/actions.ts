"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, signOutCurrentSession } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import {
  ACCOUNT_DELETED_LOGIN_REASON,
  AccountDeletionIncompleteError,
} from "./domain";
import {
  deleteOwnAccount,
  removeOwnAvatar,
  updateOwnProfile,
  uploadOwnAvatar,
} from "./mutations";
import { deleteAccountInputSchema, updateProfileInputSchema } from "./schemas";

const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const PROFILE_VALIDATION_NOTICE = "Check the highlighted fields and try again.";
const PROFILE_UNKNOWN_NOTICE =
  "The profile could not be saved. Nothing was changed. Try again.";
const AVATAR_VALIDATION_NOTICE = "Choose a PNG, JPEG or WebP image up to 2 MB.";
const AVATAR_UNKNOWN_NOTICE =
  "Avatar could not be uploaded. Nothing has changed. Your current avatar is still in use.";
const DELETE_VALIDATION_NOTICE = "Type your email address to confirm.";
const DELETE_MISMATCH_NOTICE =
  "The address must match exactly. Delete account stays held until it does.";
const DELETE_OWNER_BLOCK_NOTICE =
  "Ownership cannot be transferred in this version, so this account cannot be deleted.";
const DELETE_UNKNOWN_NOTICE =
  "The result could not be confirmed, so reload the page to check your account before trying again.";
const DELETE_INCOMPLETE_NOTICE =
  "Your profile and memberships were deleted, but your sign-in still exists. Try again to finish deleting the account.";

export type UpdateProfileActionState =
  | { status: "idle" }
  | { status: "success"; displayName: string }
  | {
      status: "error";
      code: "validation" | "unauthenticated" | "unknown";
      fieldErrors: { displayName?: string };
      notice: string;
      values: { displayName: string };
    };

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

function stringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function isFileValue(value: FormDataEntryValue | null): value is File {
  return typeof File !== "undefined" && value instanceof File;
}

function avatarFile(formData: FormData): File | null {
  const avatar = formData.get("avatar");
  if (isFileValue(avatar)) {
    return avatar;
  }
  const file = formData.get("file");
  return isFileValue(file) ? file : null;
}

export async function updateProfileAction(
  _prevState: UpdateProfileActionState,
  formData: FormData,
): Promise<UpdateProfileActionState> {
  const values = { displayName: stringField(formData, "displayName") };
  const parsed = updateProfileInputSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      code: "validation",
      fieldErrors: {
        displayName: parsed.error.issues[0]?.message ?? "Enter a display name",
      },
      notice: PROFILE_VALIDATION_NOTICE,
      values,
    };
  }

  try {
    const user = await requireUser();
    const updated = await updateOwnProfile(claimsForUser(user), parsed.data);
    revalidatePath("/account");
    return { status: "success", displayName: updated.displayName };
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        fieldErrors: {},
        notice: SESSION_EXPIRED_NOTICE,
        values,
      };
    }
    if (error instanceof ValidationError) {
      return {
        status: "error",
        code: "validation",
        fieldErrors: {
          displayName:
            error.message === "displayName"
              ? "Enter a display name"
              : error.message,
        },
        notice: PROFILE_VALIDATION_NOTICE,
        values,
      };
    }
    if (error instanceof NotFoundError) {
      return {
        status: "error",
        code: "unknown",
        fieldErrors: {},
        notice:
          "Your profile could not be found. Reload the page and try again.",
        values,
      };
    }
    if (error instanceof ForbiddenError) {
      return {
        status: "error",
        code: "unknown",
        fieldErrors: {},
        notice: "This profile can no longer be updated.",
        values,
      };
    }
    return {
      status: "error",
      code: "unknown",
      fieldErrors: {},
      notice: PROFILE_UNKNOWN_NOTICE,
      values,
    };
  }
}

export type AvatarActionState =
  | { status: "idle" }
  | { status: "success"; avatarUrl: string | null }
  | {
      status: "error";
      code: "validation" | "unauthenticated" | "unknown";
      notice: string;
    };

export async function uploadAvatarAction(
  _prevState: AvatarActionState,
  formData: FormData,
): Promise<AvatarActionState> {
  const file = avatarFile(formData);
  if (!file) {
    return {
      status: "error",
      code: "validation",
      notice: AVATAR_VALIDATION_NOTICE,
    };
  }

  try {
    const user = await requireUser();
    const uploaded = await uploadOwnAvatar(claimsForUser(user), file);
    revalidatePath("/account");
    return { status: "success", avatarUrl: uploaded.avatarUrl };
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        notice: SESSION_EXPIRED_NOTICE,
      };
    }
    if (error instanceof ValidationError) {
      return {
        status: "error",
        code: "validation",
        notice: error.message,
      };
    }
    return { status: "error", code: "unknown", notice: AVATAR_UNKNOWN_NOTICE };
  }
}

export async function removeAvatarAction(): Promise<AvatarActionState> {
  try {
    const user = await requireUser();
    await removeOwnAvatar(claimsForUser(user));
    revalidatePath("/account");
    return { status: "success", avatarUrl: null };
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        notice: SESSION_EXPIRED_NOTICE,
      };
    }
    if (error instanceof ValidationError) {
      return {
        status: "error",
        code: "validation",
        notice: error.message,
      };
    }
    return { status: "error", code: "unknown", notice: AVATAR_UNKNOWN_NOTICE };
  }
}

export type DeleteAccountActionState =
  | { status: "idle" }
  | {
      status: "error";
      code:
        | "validation"
        | "unauthenticated"
        | "owner-blocked"
        | "deletion-incomplete"
        | "unknown";
      fieldErrors: { confirmation?: string };
      organizationNames?: string[];
      notice: string;
    };

// Success clears the server session and redirects to `/login?reason=account-deleted`; never returns a success state.
export async function deleteAccountAction(
  _prevState: DeleteAccountActionState,
  formData: FormData,
): Promise<DeleteAccountActionState> {
  const parsed = deleteAccountInputSchema.safeParse({
    confirmation: stringField(formData, "confirmation"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      code: "validation",
      fieldErrors: {
        confirmation:
          parsed.error.issues[0]?.message ?? DELETE_VALIDATION_NOTICE,
      },
      notice: DELETE_VALIDATION_NOTICE,
    };
  }

  let shouldRedirect = false;
  try {
    const user = await requireUser();
    if (!user.email) {
      throw new UnauthenticatedError();
    }
    const result = await deleteOwnAccount(
      claimsForUser(user),
      parsed.data,
      user.email,
    );
    if (result.status === "owner_blocked") {
      return {
        status: "error",
        code: "owner-blocked",
        fieldErrors: {},
        organizationNames: result.organizationNames,
        notice: DELETE_OWNER_BLOCK_NOTICE,
      };
    }
    shouldRedirect = true;
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        fieldErrors: {},
        notice: SESSION_EXPIRED_NOTICE,
      };
    }
    if (error instanceof ValidationError) {
      const message =
        error.message === "confirmation"
          ? DELETE_MISMATCH_NOTICE
          : error.message;
      return {
        status: "error",
        code: "validation",
        fieldErrors: { confirmation: message },
        notice: message,
      };
    }
    if (error instanceof AccountDeletionIncompleteError) {
      return {
        status: "error",
        code: "deletion-incomplete",
        fieldErrors: {},
        notice: DELETE_INCOMPLETE_NOTICE,
      };
    }
    return {
      status: "error",
      code: "unknown",
      fieldErrors: {},
      notice: DELETE_UNKNOWN_NOTICE,
    };
  } finally {
    if (shouldRedirect) {
      try {
        await signOutCurrentSession();
      } catch {
        // Best-effort: account deletion already committed; always redirect.
      }
      redirect(`/login?reason=${ACCOUNT_DELETED_LOGIN_REASON}`);
    }
  }

  throw new Error("deleteAccountAction reached an unreachable state");
}
