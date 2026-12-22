"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import {
  bidiIsolatorsFor,
  identityIsolate,
  type IsolateText,
} from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";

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

export function revokeInvitationPrompt(
  t: MessageTranslator,
  email: string,
  isolate: IsolateText = identityIsolate,
): {
  title: string;
  description: string;
  confirmLabel: string;
} {
  const { fullName, firstName } = invitationRecipientName(email);

  return {
    title: t("Invitations.revoke.dialogTitle", { name: isolate(fullName) }),
    description: t("Invitations.revoke.dialogBody", {
      firstName: isolate(firstName),
    }),
    confirmLabel: t("Invitations.revoke.confirm"),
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
  const t = useTranslations();
  const isolate = bidiIsolatorsFor(isRtlLocale(useLocale())).auto;
  const prompt = revokeInvitationPrompt(t, email, isolate);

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
            {t("Common.actions.cancel")}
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
