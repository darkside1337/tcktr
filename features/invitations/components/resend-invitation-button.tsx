"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { InvitationRole } from "@/features/invitations/schemas";
import { useInvitationsPanel } from "./invitations-panel";

type ResendInvitationButtonProps = {
  invitation: {
    id: string;
    email: string;
    role: InvitationRole;
  };
};

// The row's live action. It crosses the server/client boundary with only the
// invitation identity; the panel owns the shared dialog and the one-time link.
export function ResendInvitationButton({
  invitation,
}: ResendInvitationButtonProps) {
  const t = useTranslations("Invitations.resend");
  const { requestResend } = useInvitationsPanel();

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-9 w-full justify-start rounded-md px-2 text-sm font-normal"
      onClick={() => requestResend(invitation)}
    >
      {t("action")}
    </Button>
  );
}
