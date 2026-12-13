"use client";

import { Button } from "../../components/ui/button";
import { QuietAction } from "../../components/shared/quiet-action";
import { useSignOut } from "../../lib/auth/use-sign-out";

type SignOutActionProps = {
  label?: string;
  variant?: "quiet" | "button";
  className?: string;
};

export function SignOutAction({
  label = "Sign out",
  variant = "quiet",
  className,
}: SignOutActionProps = {}) {
  const { pending, signOut } = useSignOut();
  const text = pending ? "Signing out…" : label;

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
