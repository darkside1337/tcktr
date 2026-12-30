"use server";

import { revalidatePath } from "next/cache";
import {
  assertDemoOrganizationId,
  requireDemoActionSession,
  requireRealActionSession,
  type ActionSession,
} from "@/lib/auth/action-session";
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

function membersPath(mode: "real" | "demo") {
  return mode === "demo" ? "/demo/o/[orgSlug]/members" : "/o/[orgSlug]/members";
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

async function resolveMemberSession(
  mode: "real" | "demo",
  organizationId: string,
): Promise<ActionSession> {
  const session: ActionSession =
    mode === "demo"
      ? await requireDemoActionSession()
      : await requireRealActionSession();
  if (session.mode === "demo") {
    assertDemoOrganizationId(session, organizationId);
  }
  return session;
}

async function changeMemberRoleForMode(
  mode: "real" | "demo",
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
    const session = await resolveMemberSession(
      mode,
      parsed.data.organizationId,
    );
    const member = await updateMemberRole(session.claims, parsed.data);
    revalidatePath(membersPath(mode), "page");
    return { status: "success", member, message: "role_changed" };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.members.change_role.failed", error, {
        action:
          mode === "demo"
            ? "demoChangeMemberRoleAction"
            : "changeMemberRoleAction",
      });
    }
    return mapMemberError(t, error, values);
  }
}

export async function changeMemberRoleAction(
  _prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  return changeMemberRoleForMode("real", _prevState, formData);
}

export async function demoChangeMemberRoleAction(
  _prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  return changeMemberRoleForMode("demo", _prevState, formData);
}

const STATUS_MESSAGES: Record<
  "suspend" | "remove" | "reactivate",
  "suspended" | "removed" | "reactivated"
> = {
  suspend: "suspended",
  remove: "removed",
  reactivate: "reactivated",
};

async function changeMemberStatusForMode(
  mode: "real" | "demo",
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
    const session = await resolveMemberSession(
      mode,
      parsed.data.organizationId,
    );
    const member = await updateMemberStatus(session.claims, parsed.data);
    revalidatePath(membersPath(mode), "page");
    return {
      status: "success",
      member,
      message: STATUS_MESSAGES[parsed.data.action],
    };
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.members.change_status.failed", error, {
        action:
          mode === "demo"
            ? "demoChangeMemberStatusAction"
            : "changeMemberStatusAction",
      });
    }
    return mapMemberError(t, error, values);
  }
}

export async function changeMemberStatusAction(
  _prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  return changeMemberStatusForMode("real", _prevState, formData);
}

export async function demoChangeMemberStatusAction(
  _prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  return changeMemberStatusForMode("demo", _prevState, formData);
}
