"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  errorCodeOrFallback,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import { getActionTranslator } from "@/lib/i18n/server";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import {
  updateMemberRole,
  updateMemberStatus,
  type ChangedMember,
} from "./mutations";
import {
  MEMBERS_MESSAGE_KEYS,
  memberMessage,
  type MemberActionErrorCode,
} from "./messages";
import {
  updateMemberRoleInputSchema,
  updateMemberStatusInputSchema,
} from "./schemas";

export type { MemberActionErrorCode } from "./messages";

export type MemberActionState =
  | { status: "idle" }
  | {
      status: "success";
      member: ChangedMember;
      message: "role_changed" | "suspended" | "removed" | "reactivated";
    }
  | {
      status: "error";
      code: MemberActionErrorCode;
      notice: string;
      values: Record<string, string>;
    };

const MEMBERS_PATH = "/o/[orgSlug]/members";

function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

function readValues(
  formData: FormData,
  keys: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    keys.map((key) => {
      const value = formData.get(key);
      return [key, typeof value === "string" ? value : ""];
    }),
  );
}

function errorState(
  code: MemberActionErrorCode,
  values: Record<string, string>,
  notice: string,
): MemberActionState {
  return { status: "error", code, notice, values };
}

function mapMemberError(
  t: MessageTranslator,
  error: unknown,
  values: Record<string, string>,
): MemberActionState {
  if (error instanceof UnauthenticatedError) {
    return errorState(
      "unauthenticated",
      values,
      memberMessage(t, "unauthenticated"),
    );
  }
  if (error instanceof ValidationError) {
    return errorState(
      "validation",
      values,
      memberMessage(
        t,
        errorCodeOrFallback(error, MEMBERS_MESSAGE_KEYS, "validation"),
      ),
    );
  }
  if (error instanceof ForbiddenError) {
    return errorState("forbidden", values, memberMessage(t, "forbidden"));
  }
  if (error instanceof NotFoundError) {
    return errorState("not-found", values, memberMessage(t, "not-found"));
  }
  if (error instanceof ConflictError) {
    return errorState(
      "conflict",
      values,
      memberMessage(
        t,
        errorCodeOrFallback(error, MEMBERS_MESSAGE_KEYS, "conflict"),
      ),
    );
  }
  return errorState("unknown", values, memberMessage(t, "unknown"));
}

const ROLE_KEYS = [
  "organizationId",
  "membershipId",
  "role",
  "expectedRole",
] as const;
const STATUS_KEYS = [
  "organizationId",
  "membershipId",
  "action",
  "expectedStatus",
] as const;

export async function changeMemberRoleAction(
  _prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  const t = await getActionTranslator();
  const values = readValues(formData, ROLE_KEYS);
  const parsed = updateMemberRoleInputSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "validation",
      values,
      memberMessage(t, "invalid_selection"),
    );
  }

  try {
    const user = await requireUser();
    const member = await updateMemberRole(claimsForUser(user), parsed.data);
    revalidatePath(MEMBERS_PATH, "page");
    return { status: "success", member, message: "role_changed" };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.members.change_role.failed", error, {
        action: "changeMemberRoleAction",
      });
    }
    return mapMemberError(t, error, values);
  }
}

const STATUS_MESSAGES: Record<
  "suspend" | "remove" | "reactivate",
  "suspended" | "removed" | "reactivated"
> = {
  suspend: "suspended",
  remove: "removed",
  reactivate: "reactivated",
};

export async function changeMemberStatusAction(
  _prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  const t = await getActionTranslator();
  const values = readValues(formData, STATUS_KEYS);
  const parsed = updateMemberStatusInputSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "validation",
      values,
      memberMessage(t, "invalid_selection"),
    );
  }

  try {
    const user = await requireUser();
    const member = await updateMemberStatus(claimsForUser(user), parsed.data);
    revalidatePath(MEMBERS_PATH, "page");
    return {
      status: "success",
      member,
      message: STATUS_MESSAGES[parsed.data.action],
    };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.members.change_status.failed", error, {
        action: "changeMemberStatusAction",
      });
    }
    return mapMemberError(t, error, values);
  }
}
