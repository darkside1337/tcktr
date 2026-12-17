"use server";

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
export async function updateProfileAction(
  prevState: UpdateProfileActionState,
  formData: FormData,
): Promise<UpdateProfileActionState> {
  void prevState;
  void formData;
  throw new Error("not implemented");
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
  prevState: AvatarActionState,
  formData: FormData,
): Promise<AvatarActionState> {
  void prevState;
  void formData;
  throw new Error("not implemented");
}
export async function removeAvatarAction(): Promise<AvatarActionState> {
  throw new Error("not implemented");
}

export type DeleteAccountActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: "validation" | "unauthenticated" | "owner-blocked" | "unknown";
      fieldErrors: { confirmation?: string };
      organizationNames?: string[];
      notice: string;
    };
// Success clears the server session and redirects to `/login?reason=account-deleted`; never returns a success state.
export async function deleteAccountAction(
  prevState: DeleteAccountActionState,
  formData: FormData,
): Promise<DeleteAccountActionState> {
  void prevState;
  void formData;
  throw new Error("not implemented");
}
