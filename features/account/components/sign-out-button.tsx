"use client";

import { Button } from "../../../components/ui/button";
import { useSignOut } from "../../../lib/auth/use-sign-out";

export function SignOutButton() {
  const { pending, signOut } = useSignOut();

  return (
    <Button
      type="button"
      variant="outline"
      onClick={signOut}
      disabled={pending}
      className="pointer-coarse:h-11"
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
