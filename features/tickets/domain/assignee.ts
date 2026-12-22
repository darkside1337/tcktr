import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import type { AssigneeOption } from "../schemas";

// A missing profile row, a null display name and a soft-deleted profile all
// read as the deleted-user placeholder; `isDeleted` lets the UI localize the
// label instead of rendering the stored English. The flag is spread in only
// when true: "not deleted" stays absent, not an explicit false.
export function assigneeOption(
  userId: string,
  displayName: string | null,
  isDeleted: boolean | null,
): AssigneeOption {
  if (isDeleted === true || displayName === null) {
    return { userId, displayName: DELETED_DISPLAY_NAME, isDeleted: true };
  }
  return { userId, displayName };
}
