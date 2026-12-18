"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import {
  updateMemberRole,
  updateMemberStatus,
  type ChangedMember,
} from "./mutations";
import {
  updateMemberRoleInputSchema,
  updateMemberStatusInputSchema,
} from "./schemas";

export type MemberActionErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "unknown";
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

const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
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
  error: unknown,
  values: Record<string, string>,
): MemberActionState {
  if (error instanceof UnauthenticatedError) {
    return errorState("unauthenticated", values, SESSION_EXPIRED_NOTICE);
  }
  if (error instanceof ValidationError) {
    return errorState("validation", values, error.message);
  }
  if (error instanceof ForbiddenError) {
    return errorState(
      "forbidden",
      values,
      "Only owners and admins can manage members.",
    );
  }
  if (error instanceof NotFoundError) {
    return errorState(
      "not-found",
      values,
      "That member could not be found. Reload the page and try again.",
    );
  }
  if (error instanceof ConflictError) {
    return errorState(
      "conflict",
      values,
      "A teammate updated this member after you loaded the page. Review the latest before changing access.",
    );
  }
  return errorState(
    "unknown",
    values,
    "The member could not be updated. Nothing was changed. Try again.",
  );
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
  const values = readValues(formData, ROLE_KEYS);
  const parsed = updateMemberRoleInputSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "validation",
      values,
      "Check the selected member and try again.",
    );
  }

  try {
    const user = await requireUser();
    const member = await updateMemberRole(claimsForUser(user), parsed.data);
    revalidatePath(MEMBERS_PATH, "page");
    return { status: "success", member, message: "role_changed" };
  } catch (error) {
    return mapMemberError(error, values);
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
  const values = readValues(formData, STATUS_KEYS);
  const parsed = updateMemberStatusInputSchema.safeParse(values);
  if (!parsed.success) {
    return errorState(
      "validation",
      values,
      "Check the selected member and try again.",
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
    return mapMemberError(error, values);
  }
}
