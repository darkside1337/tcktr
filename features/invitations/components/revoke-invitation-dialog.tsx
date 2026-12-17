"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../../components/ui/alert-dialog";

export function invitationRecipientName(email: string): {
  fullName: string;
  firstName: string;
} {
  const local = email.trim().split("@")[0] ?? email.trim();
  const words = local
    .split(/[._+-]+/)
    .filter(Boolean)
    .map(
      (word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`,
    );

  return {
    fullName: words.join(" ") || email,
    firstName: words[0] || email,
  };
}

export function revokeInvitationPrompt(email: string): {
  title: string;
  description: string;
  confirmLabel: string;
} {
  const { fullName, firstName } = invitationRecipientName(email);

  return {
    title: `Revoke ${fullName}'s invitation?`,
    description: `The link stops working immediately. The invitation stays in this list as revoked. ${firstName} needs a new invitation to join.`,
    confirmLabel: "Revoke invitation",
  };
}

type RevokeInvitationDialogProps = {
  open: boolean;
  email: string;
  notice: string | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function RevokeInvitationDialog({
  open,
  email,
  notice,
  pending,
  onOpenChange,
  onConfirm,
}: RevokeInvitationDialogProps) {
  const prompt = revokeInvitationPrompt(email);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{prompt.title}</AlertDialogTitle>
          <AlertDialogDescription>{prompt.description}</AlertDialogDescription>
        </AlertDialogHeader>
        {notice ? (
          <p role="alert" className="text-[13px] leading-5 text-destructive">
            {notice}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="ghost" disabled={pending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={pending}
          >
            {prompt.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
