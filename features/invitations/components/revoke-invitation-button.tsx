"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useInvitationsPanel } from "./invitations-panel";

type RevokeInvitationButtonProps = {
  invitation: {
    id: string;
    email: string;
  };
};

// The row's live revoke action. It crosses the server/client boundary with
// only the invitation identity; the panel owns the shared confirmation dialog.
export function RevokeInvitationButton({
  invitation,
}: RevokeInvitationButtonProps) {
  const t = useTranslations("Invitations.revoke");
  const { requestRevoke } = useInvitationsPanel();

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-9 w-full justify-start rounded-md px-2 text-sm font-normal"
      onClick={() => requestRevoke(invitation)}
    >
      {t("action")}
    </Button>
  );
}
