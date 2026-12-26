"use client";

import { useState } from "react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import type { DemoPersonaKey } from "@/features/demo/domain";
import { useDemoSession } from "./demo-session";

export type TourSwitchButtonProps = {
  persona: DemoPersonaKey;
  label: string;
  intent?: "mission";
  variant?: "primary" | "secondary";
  disabled?: boolean;
  fullWidthOnPhone?: boolean;
};

export function TourSwitchButton({
  persona,
  label,
  intent,
  variant = "primary",
  disabled = false,
  fullWidthOnPhone = false,
}: TourSwitchButtonProps) {
  const { expired } = useDemoSession();
  const [pending, setPending] = useState(false);
  const isDisabled = disabled || pending || expired;

  return (
    <form
      action="/api/demo/switch"
      method="post"
      className={fullWidthOnPhone ? "max-[720px]:w-full" : undefined}
      onSubmit={() => {
        if (!isDisabled) setPending(true);
      }}
    >
      <input type="hidden" name="persona" value={persona} />
      {intent ? <input type="hidden" name="intent" value={intent} /> : null}
      <Button
        type="submit"
        variant={variant === "secondary" ? "secondary" : "default"}
        disabled={isDisabled}
        className={cn(
          "h-11",
          variant === "secondary" && "border-control",
          fullWidthOnPhone && "max-[720px]:w-full",
        )}
      >
        {label}
      </Button>
    </form>
  );
}
