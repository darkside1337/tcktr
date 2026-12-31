"use client";

import { useState } from "react";
import { clearAllDrafts } from "@/lib/drafts/session-drafts";
import { getRealBrowserSupabaseClient } from "./browser";
import { legacyCookieClearStatements } from "./cookies";

function clearLegacyRealCookies(): void {
  for (const statement of legacyCookieClearStatements(
    document.cookie
      .split(";")
      .map((part) => part.trim().split("=")[0] ?? "")
      .filter(Boolean),
  )) {
    document.cookie = statement;
  }
}

export function useSignOut() {
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);

    const supabase = getRealBrowserSupabaseClient();

    try {
      const { error } = await supabase.auth.signOut();

      // A global sign-out needs the network; when it fails the session survives,
      // so fall back to clearing this device only. The local path removes the
      // session before the revoke request, so its error does not mean the
      // session survived.
      if (error) {
        await supabase.auth.signOut({ scope: "local" });
      }
    } catch {
      // A throwing storage or SIGNED_OUT subscriber may still have cleared the
      // session; the storage check below decides, not the error.
    }

    try {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        setPending(false);
        return;
      }
    } catch {
      setPending(false);
      return;
    }

    // A legacy default cookie is not owned by the named real client, so
    // signOut() leaves it in place; remove it so it cannot resurrect the
    // signed-out session on the next request.
    clearLegacyRealCookies();

    // Full navigation drops the client router cache; replacing the entry
    // keeps Back from returning to the signed-in page. Drafts are cleared only
    // once the session is confirmed gone, so a failed sign-out keeps them.
    clearAllDrafts();
    window.location.replace("/login");
  }

  return { pending, signOut };
}
