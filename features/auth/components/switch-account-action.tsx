"use client";

import { QuietAction } from "../../../components/shared/quiet-action";
import { useSignOut } from "../../../lib/auth/use-sign-out";

type SwitchAccountActionProps = {
  label?: string;
};

// Signs the current account out before reaching /login. The proxy's short-lived
// invite-return cookie carries the invitation through the next sign-in, so the
// token never enters `next` or the OAuth redirectTo.
export function SwitchAccountAction({
  label = "Use a different account",
}: SwitchAccountActionProps) {
  const { pending, signOut } = useSignOut();

  return (
    <QuietAction onClick={signOut} disabled={pending}>
      {pending ? "Signing out…" : label}
    </QuietAction>
  );
}
