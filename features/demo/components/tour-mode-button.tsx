"use client";

import { useState } from "react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { setDemoTourModeAction } from "@/features/demo/server/tour-actions";
import { useDemoSession } from "./demo-session";

const QUIET_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-md px-2 text-[13px] leading-5 font-medium text-on-surface-variant underline-offset-4 hover:text-on-surface hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:text-disabled";

export type TourModeButtonProps = {
  mode: "free" | "resume";
  label: string;
  variant?: "primary" | "secondary" | "quiet";
  fullWidthOnPhone?: boolean;
  className?: string;
};

export function TourModeButton({
  mode,
  label,
  variant = "primary",
  fullWidthOnPhone = false,
  className,
}: TourModeButtonProps) {
  const { expired } = useDemoSession();
  const [pending, setPending] = useState(false);
  const disabled = pending || expired;

  async function handleClick() {
    if (disabled) return;
    setPending(true);
    try {
      const result = await setDemoTourModeAction(mode);
      if (result.ok) {
        window.location.reload();
        return;
      }
    } catch {
      // Fall through to re-enable so the visitor can try again.
    }
    setPending(false);
  }

  if (variant === "quiet") {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className={cn(
          QUIET_BUTTON_CLASS,
          fullWidthOnPhone && "max-[720px]:w-full",
          className,
        )}
      >
        {label}
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant={variant === "secondary" ? "secondary" : "default"}
      onClick={handleClick}
      disabled={disabled}
      className={cn(
        "h-11",
        variant === "secondary" && "border-control",
        fullWidthOnPhone && "max-[720px]:w-full",
        className,
      )}
    >
      {label}
    </Button>
  );
}
