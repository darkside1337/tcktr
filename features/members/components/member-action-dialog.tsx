"use client";

import { useTranslations } from "next-intl";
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
import type { MemberActionPrompt } from "./member-action-copy";

type MemberActionDialogProps = {
  open: boolean;
  prompt: MemberActionPrompt | null;
  error: string | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

// The one shared member confirmation. The panel decides the prompt and the
// action; this renders the dialog and holds both buttons while pending.
export function MemberActionDialog({
  open,
  prompt,
  error,
  pending,
  onOpenChange,
  onConfirm,
}: MemberActionDialogProps) {
  const t = useTranslations();

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {prompt ? (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{prompt.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {prompt.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-[13px] leading-5 text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel variant="ghost" disabled={pending}>
              {t("Common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant={prompt.destructive ? "destructive" : "default"}
              onClick={onConfirm}
              disabled={pending}
            >
              {prompt.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      ) : null}
    </AlertDialog>
  );
}
