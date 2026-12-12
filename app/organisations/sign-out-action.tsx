"use client";

import { QuietAction } from "../../components/shared/quiet-action";
import { useSignOut } from "../../lib/auth/use-sign-out";

export function SignOutAction() {
  const { pending, signOut } = useSignOut();

  return (
    <QuietAction onClick={signOut} disabled={pending}>
      {pending ? "Signing out…" : "Sign out"}
    </QuietAction>
  );
}
