"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { QuietAction } from "@/components/shared/quiet-action";
import { useSignOut } from "@/lib/auth/use-sign-out";

type SignOutActionProps = {
  label?: string;
  variant?: "quiet" | "button";
  className?: string;
};

export function SignOutAction({
  label,
  variant = "quiet",
  className,
}: SignOutActionProps = {}) {
  const t = useTranslations("Common.actions");
  const { pending, signOut } = useSignOut();
  const text = pending ? t("signingOut") : (label ?? t("signOut"));

  if (variant === "button") {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={signOut}
        disabled={pending}
        className={className}
      >
        {text}
      </Button>
    );
  }

  return (
    <QuietAction onClick={signOut} disabled={pending} className={className}>
      {text}
    </QuietAction>
  );
}
