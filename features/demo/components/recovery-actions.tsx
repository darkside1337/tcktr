"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "cn";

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
import { Button } from "@/components/ui/button";
import { useDemoSession } from "./demo-session";

const QUIET_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-md px-2 text-[13px] leading-5 font-medium text-on-surface-variant underline-offset-4 hover:text-on-surface hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:text-disabled";

type RecoveryConfirm = "reset" | "exit";

export function RecoveryActions() {
  const t = useTranslations();
  const { expired } = useDemoSession();
  const [confirm, setConfirm] = useState<RecoveryConfirm | null>(null);
  const resetForm = useRef<HTMLFormElement>(null);
  const exitForm = useRef<HTMLFormElement>(null);

  function submit(form: HTMLFormElement | null) {
    if (expired || !form) return;
    setConfirm(null);
    form.requestSubmit();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 max-[720px]:flex-col max-[720px]:items-stretch">
        <Button
          type="button"
          disabled={expired}
          onClick={() => setConfirm("reset")}
          className="h-11 max-[720px]:w-full"
        >
          {t("Demo.bar.reset")}
        </Button>
        <button
          type="button"
          disabled={expired}
          onClick={() => setConfirm("exit")}
          className={cn(QUIET_BUTTON_CLASS, "max-[720px]:w-full")}
        >
          {t("Demo.bar.exit")}
        </button>
      </div>
      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        {confirm ? (
          <AlertDialogContent className="data-[size=default]:max-w-[440px] max-[900px]:w-[calc(100%-3rem)]">
            <AlertDialogHeader>
              <AlertDialogTitle className="max-[900px]:text-[19px] max-[900px]:leading-[30px]">
                {confirm === "reset"
                  ? t("Demo.bar.resetConfirm.title")
                  : t("Demo.bar.exitConfirm.title")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {confirm === "reset"
                  ? t("Demo.bar.resetConfirm.body")
                  : t("Demo.bar.exitConfirm.body")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                className="max-[900px]:h-11"
                variant="ghost"
                disabled={expired}
                onClick={() => setConfirm(null)}
              >
                {t("Common.actions.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                className="max-[900px]:h-11"
                type="button"
                variant="destructive"
                disabled={expired}
                onClick={() =>
                  submit(
                    confirm === "reset" ? resetForm.current : exitForm.current,
                  )
                }
              >
                {confirm === "reset"
                  ? t("Demo.bar.resetConfirm.confirm")
                  : t("Demo.bar.exitConfirm.confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
      <form ref={resetForm} action="/demo/api/reset" method="post" hidden />
      <form ref={exitForm} action="/demo/api/exit" method="post" hidden />
    </>
  );
}
