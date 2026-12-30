"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRealUser, signOutCurrentSession } from "@/lib/auth/server";
import { requireRealActionSession } from "@/lib/auth/action-session";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  errorCodeOrFallback,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import { getActionTranslator } from "@/lib/i18n/server";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import {
  ACCOUNT_DELETED_LOGIN_REASON,
  AccountDeletionIncompleteError,
} from "./domain";
import {
  ACCOUNT_MESSAGE_KEYS,
  deleteAccountFieldErrorCodes,
  profileFieldErrorCodes,
  resolveAccountMessage,
} from "./messages";
import {
  deleteOwnAccount,
  removeOwnAvatar,
  updateOwnProfile,
  uploadOwnAvatar,
} from "./mutations";
import {
  DISPLAY_NAME_MAX_LENGTH,
  deleteAccountInputSchema,
  updateProfileInputSchema,
} from "./schemas";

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
  const t = await getActionTranslator();
  const values = { displayName: stringField(formData, "displayName") };
  const parsed = updateProfileInputSchema.safeParse(values);
  if (!parsed.success) {
    const { displayName } = profileFieldErrorCodes(parsed.error.issues);
    return {
      status: "error",
      code: "validation",
      fieldErrors: {
        displayName: resolveAccountMessage(
          t,
          displayName ?? "display_name_required",
          { max: DISPLAY_NAME_MAX_LENGTH },
        ),
      },
      notice: resolveAccountMessage(t, "profile_validation"),
      values,
    };
  }

  try {
    const { claims } = await requireRealActionSession();
    const updated = await updateOwnProfile(claims, parsed.data);
    revalidatePath("/account");
    return { status: "success", displayName: updated.displayName };
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return {
        status: "error",
        code: "unauthenticated",
        fieldErrors: {},
        notice: resolveAccountMessage(t, "session_expired"),
        values,
      };
    }
    if (error instanceof ValidationError) {
      const code = errorCodeOrFallback(
        error,
        ACCOUNT_MESSAGE_KEYS,
        "display_name_invalid",
      );
      return {
        status: "error",
        code: "validation",
        fieldErrors: { displayName: resolveAccountMessage(t, code) },
        notice: resolveAccountMessage(t, "profile_validation"),
        values,
      };
    }
    if (error instanceof NotFoundError) {
      return {
        status: "error",
        code: "unknown",
        fieldErrors: {},
        notice: resolveAccountMessage(t, "profile_not_found"),
        values,
      };
    }
    if (error instanceof ForbiddenError) {
      return {
        status: "error",
        code: "unknown",
        fieldErrors: {},
        notice: resolveAccountMessage(t, "profile_no_longer_updatable"),
        values,
      };
    }
    if (!isCodedError(error)) {
      await logError("action.account.profile_update.failed", error, {
        action: "updateProfileAction",
      });
    }
    return {
      status: "error",
      code: "unknown",
      fieldErrors: {},
      notice: resolveAccountMessage(t, "profile_unknown"),
      values,
    };
  }
}

export type AvatarActionState =
  | { status: "idle" }
  | { status: "success"; avatarUrl: string | null }
  | {
      status: "error";
      code: "validation" | "unauthenticated" | "forbidden" | "unknown";
      operation: "upload" | "remove";
      notice: string;
    };

function avatarActionError(
  t: MessageTranslator,
  error: unknown,
): AvatarActionState {
  if (error instanceof UnauthenticatedError) {
    return {
      status: "error",
      code: "unauthenticated",
      operation: "upload",
      notice: resolveAccountMessage(t, "session_expired"),
    };
  }
  if (error instanceof ValidationError) {
    const code = errorCodeOrFallback(
      error,
      ACCOUNT_MESSAGE_KEYS,
      "avatar_validation",
    );
    return {
      status: "error",
      code: "validation",
      operation: "upload",
      notice: resolveAccountMessage(t, code),
    };
  }
  if (error instanceof ForbiddenError) {
    return {
      status: "error",
      code: "forbidden",
      operation: "upload",
      notice: resolveAccountMessage(t, "avatar_unknown"),
    };
  }
  return {
    status: "error",
    code: "unknown",
    operation: "upload",
    notice: resolveAccountMessage(t, "avatar_unknown"),
  };
}

function removeAvatarActionError(
  t: MessageTranslator,
  error: unknown,
): AvatarActionState {
  if (error instanceof UnauthenticatedError) {
    return {
      status: "error",
      code: "unauthenticated",
      operation: "remove",
      notice: resolveAccountMessage(t, "session_expired"),
    };
  }
  if (error instanceof ForbiddenError) {
    return {
      status: "error",
      code: "forbidden",
      operation: "remove",
      notice: resolveAccountMessage(t, "avatar_remove_unknown"),
    };
  }
  return {
    status: "error",
    code: "unknown",
    operation: "remove",
    notice: resolveAccountMessage(t, "avatar_remove_unknown"),
  };
}

export async function uploadAvatarAction(
  _prevState: AvatarActionState,
  formData: FormData,
): Promise<AvatarActionState> {
  const t = await getActionTranslator();
  const file = avatarFile(formData);
  if (!file) {
    return {
      status: "error",
      code: "validation",
      operation: "upload",
      notice: resolveAccountMessage(t, "avatar_validation"),
    };
  }

  try {
    const { claims } = await requireRealActionSession();
    const uploaded = await uploadOwnAvatar(claims, file);
    revalidatePath("/account");
    return { status: "success", avatarUrl: uploaded.avatarUrl };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.account.avatar_upload.failed", error, {
        action: "uploadAvatarAction",
      });
    }
    return avatarActionError(t, error);
  }
}

export async function removeAvatarAction(): Promise<AvatarActionState> {
  const t = await getActionTranslator();
  try {
    const { claims } = await requireRealActionSession();
    await removeOwnAvatar(claims);
    revalidatePath("/account");
    return { status: "success", avatarUrl: null };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.account.avatar_remove.failed", error, {
        action: "removeAvatarAction",
      });
    }
    return removeAvatarActionError(t, error);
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
  const t = await getActionTranslator();
  const parsed = deleteAccountInputSchema.safeParse({
    confirmation: stringField(formData, "confirmation"),
  });
  if (!parsed.success) {
    const { confirmation } = deleteAccountFieldErrorCodes(parsed.error.issues);
    return {
      status: "error",
      code: "validation",
      fieldErrors: {
        confirmation: resolveAccountMessage(
          t,
          confirmation ?? "confirmation_required",
        ),
      },
      notice: resolveAccountMessage(t, "delete_validation"),
    };
  }

  let shouldRedirect = false;
  try {
    const { claims } = await requireRealActionSession();
    const user = await requireRealUser();
    if (!user.email) {
      throw new UnauthenticatedError();
    }
    const result = await deleteOwnAccount(claims, parsed.data, user.email);
    if (result.status === "owner_blocked") {
      return {
        status: "error",
        code: "owner-blocked",
        fieldErrors: {},
        organizationNames: result.organizationNames,
        notice: resolveAccountMessage(t, "delete_owner_block"),
      };
    }
    shouldRedirect = true;
  } catch (error) {
    if (
      error instanceof UnauthenticatedError ||
      error instanceof ForbiddenError
    ) {
      return {
        status: "error",
        code: "unauthenticated",
        fieldErrors: {},
        notice: resolveAccountMessage(t, "session_expired"),
      };
    }
    if (error instanceof ValidationError) {
      const code = errorCodeOrFallback(
        error,
        ACCOUNT_MESSAGE_KEYS,
        "delete_validation",
      );
      const message = resolveAccountMessage(t, code);
      return {
        status: "error",
        code: "validation",
        fieldErrors: { confirmation: message },
        notice: message,
      };
    }
    if (error instanceof AccountDeletionIncompleteError) {
      const code = errorCodeOrFallback(
        error,
        ACCOUNT_MESSAGE_KEYS,
        "delete_incomplete",
      );
      return {
        status: "error",
        code: "deletion-incomplete",
        fieldErrors: {},
        notice: resolveAccountMessage(t, code),
      };
    }
    if (!isCodedError(error)) {
      await logError("action.account.delete.failed", error, {
        action: "deleteAccountAction",
      });
    }
    return {
      status: "error",
      code: "unknown",
      fieldErrors: {},
      notice: resolveAccountMessage(t, "delete_unknown"),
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
