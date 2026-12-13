"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { createBrowserSupabaseClient } from "@/lib/auth/browser";
import { InlineNotice } from "./inline-notice";

type GoogleButtonProps = {
  label?: string;
  /**
   * Post-sign-in destination, forwarded as the `next` query param on the
   * `/auth/callback` URL. This value crosses a trust boundary: only a
   * same-origin relative path (`/...`, never `//...`) is forwarded, so an
   * attacker-supplied absolute or protocol-relative URL cannot become an
   * open redirect.
   */
  next?: string;
};

type State =
  | { kind: "idle" }
  | { kind: "redirecting" }
  | { kind: "error"; reason: "provider" | "rate-limited" };

// If the browser blocks the redirect (e.g. a sandboxed iframe), release the
// disabled button after this long so the user is not trapped.
const NAVIGATION_FALLBACK_MS = 10_000;

function GoogleMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 48 48"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65Z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19Z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"
      />
    </svg>
  );
}

export function GoogleButton({
  label = "Continue with Google",
  next,
}: GoogleButtonProps) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const redirecting = state.kind === "redirecting";
  // Re-entrancy guard set synchronously: `state` only changes on the next
  // render, so a closure check lets two same-tick taps both through.
  const busy = useRef(false);
  const fallbackTimer = useRef<number | null>(null);
  const navigationFrame = useRef<number | null>(null);
  const navigationTimer = useRef<number | null>(null);

  const cancelNavigation = useCallback(() => {
    if (navigationFrame.current !== null) {
      window.cancelAnimationFrame(navigationFrame.current);
      navigationFrame.current = null;
    }
    if (navigationTimer.current !== null) {
      window.clearTimeout(navigationTimer.current);
      navigationTimer.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelNavigation();
      if (fallbackTimer.current !== null) {
        window.clearTimeout(fallbackTimer.current);
        fallbackTimer.current = null;
      }
    };
  }, [cancelNavigation]);

  let actionLabel = label;
  if (state.kind === "error") actionLabel = "Try again with Google";
  if (redirecting) actionLabel = "Redirecting to Google…";

  const liveMessage = redirecting ? "Redirecting to Google." : "";

  async function signIn() {
    // Re-entrancy guard: a rapid second tap can arrive before React re-renders
    // with the disabled button.
    if (busy.current) return;
    busy.current = true;

    setState({ kind: "redirecting" });

    try {
      const callback = new URL("/auth/callback", window.location.origin);
      // `next` is untrusted; only forward a same-origin relative path. Reject
      // protocol-relative (`//host`) forms that would become an off-site URL.
      if (next && next.startsWith("/") && !next.startsWith("//")) {
        callback.searchParams.set("next", next);
      }

      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callback.toString(),
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        busy.current = false;
        setState({
          kind: "error",
          reason: error.status === 429 ? "rate-limited" : "provider",
        });
        return;
      }

      if (!data.url) {
        // No error and no authorize URL: never leave the button stuck.
        busy.current = false;
        setState({ kind: "error", reason: "provider" });
        return;
      }

      const authorizeUrl = data.url;
      // TODO(brand): the light-theme hover (#f8fafd) and pressed (#f1f3f4) fills
      // are approximations; Google's guidelines specify Material state layers
      // over #FFFFFF/#747775/#1F1F1F rather than named hover hexes. Confirm
      // against the current Sign in with Google guidelines before changing.

      if (fallbackTimer.current !== null) {
        window.clearTimeout(fallbackTimer.current);
      }
      fallbackTimer.current = window.setTimeout(() => {
        fallbackTimer.current = null;
        // The deferred navigation can still be queued (rAF pauses in a hidden
        // tab); cancel it so a retry cannot navigate with a stale verifier.
        cancelNavigation();
        // The redirect never happened, so let the user start over.
        busy.current = false;
        setState({ kind: "idle" });
      }, NAVIGATION_FALLBACK_MS);

      // NOTE: if additional OAuth providers are added, hoist this
      // paint-then-navigate logic into a shared helper.
      // Let the held action paint before the browser leaves the page.
      cancelNavigation();
      navigationFrame.current = window.requestAnimationFrame(() => {
        navigationFrame.current = null;
        navigationTimer.current = window.setTimeout(() => {
          navigationTimer.current = null;
          window.location.assign(authorizeUrl);
        }, 0);
      });
    } catch {
      busy.current = false;
      setState({ kind: "error", reason: "provider" });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {state.kind === "error" && state.reason === "provider" ? (
        <InlineNotice
          tone="error"
          title="Google could not complete the sign-in."
        >
          Nothing was saved. Try again with Google, or use a different account.
        </InlineNotice>
      ) : null}
      {state.kind === "error" && state.reason === "rate-limited" ? (
        <InlineNotice tone="warning" title="Too many sign-in attempts.">
          Wait a moment, then continue with Google.
        </InlineNotice>
      ) : null}

      <button
        type="button"
        onClick={signIn}
        disabled={redirecting}
        aria-busy={redirecting}
        className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-full border border-[#747775] bg-white px-4 text-[13px] leading-5 font-medium text-[#1f1f1f] transition-colors hover:bg-[#f8fafd] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-[#f1f3f4] disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-disabled pointer-coarse:h-11"
      >
        {redirecting ? (
          <Spinner
            aria-hidden="true"
            className="size-4 border-border border-t-foreground"
          />
        ) : (
          <GoogleMark />
        )}
        <span>{actionLabel}</span>
      </button>

      {redirecting ? (
        <p className="text-[13px] leading-5 text-muted-foreground">
          You will return here if you cancel at Google.
        </p>
      ) : null}

      {/* Kept mounted so screen readers pick up text changes reliably. */}
      <p role="status" className="sr-only">
        {liveMessage}
      </p>
    </div>
  );
}
