"use client";

import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";

// The desktop head's secondary "Change status" trigger. It lives in the
// StaffTicketHead `changeStatusAction` slot (xl only); the page passes it
// only while the ticket is not closed, because a closed rail is fully
// read-only and reopening happens through the closed notice.
//
// Contract with the rail: clicking this trigger expands the rail's Status
// editor in place and moves focus to its checked tile. The rail editor is
// the only Status radiogroup inside `[data-ticket-rail]`; when it is not
// mounted yet, the trigger clicks the rail's Status Change button
// (`[data-change-status-edit]`), whose own effect focuses the checked tile
// on expand. When the editor is already open it simply refocuses the
// checked (or first enabled) tile. No-ops when no rail is on the page.
export type StaffChangeStatusTriggerProps = {
  disabled?: boolean;
};

export function StaffChangeStatusTrigger({
  disabled = false,
}: StaffChangeStatusTriggerProps) {
  const t = useTranslations("Conversations.staff.actions");

  function handleClick() {
    const rail = document.querySelector("[data-ticket-rail]");
    if (!rail) {
      return;
    }
    const editorTile =
      rail.querySelector<HTMLInputElement>(
        '[data-rail-editor="status"] input[type="radio"]:checked:not(:disabled)',
      ) ??
      rail.querySelector<HTMLInputElement>(
        '[data-rail-editor="status"] input[type="radio"]:not(:disabled)',
      );
    if (editorTile) {
      editorTile.focus();
      return;
    }
    rail.querySelector<HTMLButtonElement>("[data-change-status-edit]")?.click();
  }

  return (
    <button
      type="button"
      data-change-status
      disabled={disabled || undefined}
      onClick={handleClick}
      className={buttonVariants({ variant: "outline" })}
    >
      {t("changeStatus")}
    </button>
  );
}
