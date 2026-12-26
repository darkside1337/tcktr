"use client";

import { useState } from "react";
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

const BAR_ACTION_CLASS =
  "h-9 min-w-9 rounded-full px-2 text-[13px] leading-5 font-medium text-on-surface-variant hover:bg-surface hover:text-on-surface pointer-coarse:min-w-11 max-[900px]:h-11 max-[900px]:min-w-11 max-[900px]:px-1";

export type DemoBarPersona = "maya" | "jordan" | "priya";
export type DemoBarConfirm = "reset" | "exit";

export type DemoBarProps = {
  /** Current session persona; also sets data-persona on the ribbon. */
  persona?: DemoBarPersona;
  /** Explicit persona toggle state. Defaults to persona === "maya". */
  mayaPressed?: boolean;
  /** Explicit persona toggle state. Defaults to persona === "jordan". */
  jordanPressed?: boolean;
  /** Explicit persona toggle state. Defaults to persona === "priya". */
  priyaPressed?: boolean;
  /** Remaining sandbox time shown in the UI, e.g. "57:42". */
  time: string;
  /** ISO 8601 duration matching time, e.g. "PT57M42S". */
  timeIso: string;
  /** Current persona name stated in words. */
  viewer: string;
  /** Current persona role label. */
  role: string;
  /** Holds the ribbon and confirmation actions while a mutation runs. */
  pending?: boolean;
  /** Optional controlled confirmation dialog; omit for internal state. */
  confirmOpen?: DemoBarConfirm | null;
  onConfirmOpenChange?: (value: DemoBarConfirm | null) => void;
  onSwitchPersona?: (persona: DemoBarPersona) => void;
  onResume?: () => void;
  onReset?: () => void;
  onExit?: () => void;
  /** Shows the quiet Resume tour action before Reset when a step is resumable. */
  canResume?: boolean;
  /** Disables every bar and confirmation action once the session expires. */
  expired?: boolean;
  className?: string;
};

export function DemoBar({
  persona = "maya",
  mayaPressed,
  jordanPressed,
  priyaPressed,
  time,
  timeIso,
  viewer,
  role,
  pending = false,
  confirmOpen,
  onConfirmOpenChange,
  onSwitchPersona,
  onResume,
  onReset,
  onExit,
  canResume = false,
  expired = false,
  className,
}: DemoBarProps) {
  const t = useTranslations();
  const actionsDisabled = pending || expired;
  const [internalConfirm, setInternalConfirm] = useState<DemoBarConfirm | null>(
    null,
  );
  const confirm = confirmOpen !== undefined ? confirmOpen : internalConfirm;

  function setConfirm(next: DemoBarConfirm | null) {
    if (confirmOpen === undefined) setInternalConfirm(next);
    onConfirmOpenChange?.(next);
  }

  const mayaActive = mayaPressed ?? persona === "maya";
  const jordanActive = jordanPressed ?? persona === "jordan";
  const priyaActive = priyaPressed ?? persona === "priya";

  const people = {
    maya: {
      name: t("Demo.personas.maya.name"),
      label: t("Demo.personas.maya.label"),
      role: t("Demo.personas.maya.role"),
    },
    jordan: {
      name: t("Demo.personas.jordan.name"),
      label: t("Demo.personas.jordan.label"),
      role: t("Demo.personas.jordan.role"),
    },
    priya: {
      name: t("Demo.personas.priya.name"),
      label: t("Demo.personas.priya.label"),
      role: t("Demo.personas.priya.role"),
    },
  } as const;

  const personaButtons: Array<{
    key: DemoBarPersona;
    pressed: boolean;
  }> = [
    { key: "maya", pressed: mayaActive },
    { key: "jordan", pressed: jordanActive },
    { key: "priya", pressed: priyaActive },
  ];

  return (
    <>
      <div
        role="region"
        aria-label={t("Demo.bar.liveSandbox")}
        data-persona={persona}
        data-expired={expired ? "true" : undefined}
        aria-hidden={confirm ? true : undefined}
        inert={confirm ? true : undefined}
        className={cn(
          "flex min-h-[52px] w-full items-center justify-between gap-4 border-b border-border bg-surface-container px-6 py-2 font-sans text-[13px] leading-5 text-on-surface",
          "max-[900px]:grid max-[900px]:min-h-0 max-[900px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[900px]:items-center max-[900px]:gap-x-2 max-[900px]:gap-y-2 max-[900px]:px-4 max-[900px]:py-2",
          canResume
            ? "max-[900px]:grid-rows-[auto_auto_auto]"
            : "max-[900px]:grid-rows-[auto_auto]",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-4 max-[900px]:contents">
          <p className="inline-flex items-center gap-1 font-medium whitespace-nowrap max-[900px]:col-start-1 max-[900px]:row-start-1">
            <span
              aria-hidden="true"
              className="size-1.5 flex-none rounded-full bg-success"
            />
            <span>{t("Demo.bar.liveSandbox")}</span>
          </p>
          <span
            aria-hidden="true"
            className="h-4 w-px flex-none bg-border max-[900px]:hidden"
          />
          <p
            className={cn(
              "min-w-0 whitespace-nowrap text-on-surface-variant tabular-nums max-[900px]:col-start-2 max-[900px]:row-start-1",
              canResume
                ? "max-[359px]:whitespace-normal"
                : "max-[900px]:whitespace-normal",
            )}
          >
            <time dateTime={timeIso} className="tabular-nums">
              {time}
            </time>
            <span> {t("Demo.bar.left")}</span>
          </p>
          <span
            aria-hidden="true"
            className="h-4 w-px flex-none bg-border max-[900px]:hidden"
          />
          <p className="hidden min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-on-surface-variant min-[1181px]:block max-[900px]:col-span-2 max-[900px]:col-start-1 max-[900px]:row-start-2 max-[900px]:block">
            <span className="max-[900px]:hidden">{t("Demo.bar.youAre")} </span>
            <strong className="font-medium text-on-surface">{viewer}</strong>
            <span>{t("Demo.bar.roleSeparator")}</span>
            <span>{role}</span>
          </p>
        </div>

        <div
          role="group"
          aria-label={t("Demo.bar.switchPersona")}
          className={cn(
            "flex flex-none items-center gap-1 max-[900px]:col-start-3 max-[900px]:row-start-2 max-[900px]:justify-self-end",
            canResume && "max-[359px]:gap-0",
          )}
        >
          <span
            aria-hidden="true"
            className="me-1 text-on-surface-variant max-[900px]:hidden"
          >
            {t("Demo.bar.viewAs")}
          </span>
          {personaButtons.map(({ key, pressed }) => (
            <Button
              key={key}
              type="button"
              variant="ghost"
              data-persona={key}
              aria-label={t("Demo.bar.switchTo", {
                name: people[key].name,
                role: people[key].role,
              })}
              aria-pressed={pressed}
              disabled={actionsDisabled}
              onClick={() => onSwitchPersona?.(key)}
              className={cn(
                "h-9 min-w-9 rounded-full border px-4 text-[13px] leading-5 font-medium text-on-surface-variant",
                "pointer-coarse:min-w-11 max-[900px]:h-11 max-[900px]:min-w-11 max-[900px]:px-2",
                pressed
                  ? "border-control bg-surface text-on-surface hover:bg-surface"
                  : "border-transparent bg-transparent",
              )}
            >
              {people[key].label}
            </Button>
          ))}
        </div>

        <div
          className={cn(
            "flex flex-none items-center gap-2",
            canResume
              ? "max-[900px]:col-span-3 max-[900px]:col-start-1 max-[900px]:row-start-3 max-[900px]:w-full max-[900px]:justify-between max-[900px]:border-t max-[900px]:border-border max-[900px]:pt-2"
              : "max-[900px]:col-start-3 max-[900px]:row-start-1 max-[900px]:justify-self-end",
          )}
        >
          {canResume ? (
            <>
              <Button
                type="button"
                variant="ghost"
                disabled={actionsDisabled}
                onClick={() => onResume?.()}
                className={BAR_ACTION_CLASS}
              >
                {t("Demo.tour.resume")}
              </Button>
              <span
                aria-hidden="true"
                className="h-4 w-px flex-none bg-border max-[900px]:hidden"
              />
            </>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            disabled={actionsDisabled}
            onClick={() => setConfirm("reset")}
            className={BAR_ACTION_CLASS}
          >
            {t("Demo.bar.reset")}
          </Button>
          <span
            aria-hidden="true"
            className="h-4 w-px flex-none bg-border max-[900px]:hidden"
          />
          <Button
            type="button"
            variant="ghost"
            disabled={actionsDisabled}
            onClick={() => setConfirm("exit")}
            className={BAR_ACTION_CLASS}
          >
            {t("Demo.bar.exit")}
          </Button>
        </div>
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
                disabled={actionsDisabled}
                onClick={() => setConfirm(null)}
              >
                {t("Common.actions.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                className="max-[900px]:h-11"
                type="button"
                variant="destructive"
                disabled={actionsDisabled}
                onClick={() => {
                  const action = confirm;
                  setConfirm(null);
                  if (action === "reset") onReset?.();
                  else if (action === "exit") onExit?.();
                }}
              >
                {confirm === "reset"
                  ? t("Demo.bar.resetConfirm.confirm")
                  : t("Demo.bar.exitConfirm.confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
    </>
  );
}
