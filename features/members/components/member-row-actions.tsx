"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { MemberActionTarget } from "./member-action-copy";
import { useMembersPanel } from "./members-panel";

type MemberRowActionsProps = {
  member: MemberActionTarget;
  nextRole: "admin" | "agent" | null;
  canChangeRole: boolean;
  canSuspend: boolean;
  canRemove: boolean;
  canReactivate: boolean;
};

const ACTION_CLASS =
  "h-9 w-full justify-start rounded-md px-2 text-sm font-normal";

export function MemberRowActions({
  member,
  nextRole,
  canChangeRole,
  canSuspend,
  canRemove,
  canReactivate,
}: MemberRowActionsProps) {
  const t = useTranslations("Members");
  const { requestAction } = useMembersPanel();

  return (
    <>
      {canChangeRole && nextRole ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={ACTION_CLASS}
          onClick={() =>
            requestAction({ type: "role", target: member, role: nextRole })
          }
        >
          {nextRole === "admin" ? t("actions.promote") : t("actions.demote")}
        </Button>
      ) : null}
      {canSuspend ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={ACTION_CLASS}
          onClick={() =>
            requestAction({
              type: "status",
              target: member,
              action: "suspend",
            })
          }
        >
          {t("actions.suspend")}
        </Button>
      ) : null}
      {canRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={ACTION_CLASS}
          onClick={() =>
            requestAction({ type: "status", target: member, action: "remove" })
          }
        >
          {t("actions.remove")}
        </Button>
      ) : null}
      {canReactivate ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={ACTION_CLASS}
          onClick={() =>
            requestAction({
              type: "status",
              target: member,
              action: "reactivate",
            })
          }
        >
          {t("actions.reactivate")}
        </Button>
      ) : null}
    </>
  );
}
