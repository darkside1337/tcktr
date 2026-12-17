"use server";
import type { ChangedMember } from "./mutations";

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
export async function changeMemberRoleAction(
  prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  void prevState;
  void formData;
  throw new Error("not implemented");
}
export async function changeMemberStatusAction(
  prevState: MemberActionState,
  formData: FormData,
): Promise<MemberActionState> {
  void prevState;
  void formData;
  throw new Error("not implemented");
}
