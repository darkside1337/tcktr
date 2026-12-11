"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QuietAction } from "../../components/shared/quiet-action";
import { createBrowserSupabaseClient } from "../../lib/auth/browser";

export function SignOutAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <QuietAction onClick={signOut} disabled={pending}>
      {pending ? "Signing out…" : "Sign out"}
    </QuietAction>
  );
}
