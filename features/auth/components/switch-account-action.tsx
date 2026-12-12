"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QuietAction } from "../../../components/shared/quiet-action";
import { createBrowserSupabaseClient } from "../../../lib/auth/browser";

type SwitchAccountActionProps = {
  label?: string;
};

// Signs the current account out before reaching /login. The proxy's short-lived
// invite-return cookie carries the invitation through the next sign-in, so the
// token never enters `next` or the OAuth redirectTo.
export function SwitchAccountAction({
  label = "Use a different account",
}: SwitchAccountActionProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function switchAccount() {
    setPending(true);
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <QuietAction onClick={switchAccount} disabled={pending}>
      {pending ? "Signing out…" : label}
    </QuietAction>
  );
}
