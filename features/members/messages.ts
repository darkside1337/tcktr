import {
  resolveMessage,
  type MessageTranslator,
} from "@/lib/i18n/error-message";
import type { MessageKey } from "@/lib/i18n/message-key";
import type { ErrorParams } from "@/lib/observability/errors";

// Outcome codes returned in MemberActionState.code. The action state shape is
// part of the existing contract, so these stay hyphenated.
export type MemberActionErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "unknown";

// Stable codes thrown by member mutations and schema parsing.
export type MemberDomainErrorCode =
  | "invalid_member_change"
  | "role_change_not_allowed"
  | "status_change_not_allowed"
  | "member_changed";

export type MemberErrorCode =
  MemberActionErrorCode | MemberDomainErrorCode | "invalid_selection";

// Exhaustive: a missing or extra code is a compile error. Every value is an
// existing key in messages/en.json.
export const MEMBERS_MESSAGE_KEYS: Record<MemberErrorCode, MessageKey> = {
  validation: "Members.Errors.invalidMemberChange",
  unauthenticated: "Members.Errors.sessionExpired",
  forbidden: "Members.Errors.forbidden",
  "not-found": "Members.Errors.notFound",
  conflict: "Members.Errors.conflict",
  unknown: "Members.Errors.unknown",
  invalid_member_change: "Members.Errors.invalidMemberChange",
  role_change_not_allowed: "Members.Errors.roleChangeNotAllowed",
  status_change_not_allowed: "Members.Errors.statusChangeNotAllowed",
  member_changed: "Members.Errors.conflict",
  invalid_selection: "Members.Validation.invalidSelection",
};

// Keeps mutation codes checked against the contract union at the call site.
export function memberErrorCode<Code extends MemberErrorCode>(
  code: Code,
): Code {
  return code;
}

export function memberMessage(
  t: MessageTranslator,
  code: MemberErrorCode,
  params?: ErrorParams,
): string {
  return resolveMessage(t, MEMBERS_MESSAGE_KEYS, code, params);
}
