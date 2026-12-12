"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/ui/button";
import { Spinner } from "../../../components/ui/spinner";
import { InlineNotice } from "../../../components/shared/inline-notice";
import {
  acceptInvitationAction,
  type AcceptInvitationActionErrorCode,
  type AcceptInvitationActionState,
} from "../actions";

const INITIAL_STATE: AcceptInvitationActionState = { status: "idle" };

const GO_TO_ORGANISATIONS_HREF = "/organisations";
const GO_TO_ORGANISATIONS_LABEL = "Go to organisations";

type FailureCopy = {
  title: string;
  body: string;
  terminal: boolean;
};

// Each typed conflict uses its P0 copy row; an unknown failure is the generic
// retry. The returned state's token is never rendered.
function failureCopy(
  code: AcceptInvitationActionErrorCode,
  organizationName: string,
): FailureCopy {
  switch (code) {
    case "expired":
      return {
        title: "This invitation has expired",
        body: "Invitations last seven days. Ask an administrator to resend it.",
        terminal: true,
      };
    case "revoked":
      return {
        title: "This invitation was revoked",
        body: "The link no longer works. Ask an administrator for a new invitation.",
        terminal: true,
      };
    case "already-accepted":
      return {
        title: "This invitation was already accepted",
        body: "Each invitation can be used once. Sign in to open your organisation.",
        terminal: true,
      };
    case "role-conflict":
      return {
        title: `You are already a member of ${organizationName}`,
        body: "Your role cannot be changed by accepting an invitation. Ask an owner or admin to update your membership.",
        terminal: true,
      };
    case "assigned-tickets":
      return {
        title: "This membership still has assigned tickets",
        body: "Ask an admin to unassign them before accepting this invitation.",
        terminal: true,
      };
    default:
      return {
        title: "The invitation could not be accepted",
        body: "Nothing was changed. Try again.",
        terminal: false,
      };
  }
}

type AcceptInvitationProps = {
  token: string;
  organizationName: string;
};

// The P-06 accept leaf. On success the Server Action redirects to P-09/P-08;
// this component never renders its own success state.
export function AcceptInvitation({
  token,
  organizationName,
}: AcceptInvitationProps) {
  const [state, formAction, isPending] = useActionState(
    acceptInvitationAction,
    INITIAL_STATE,
  );
  const router = useRouter();

  const sessionExpired =
    state.status === "error" &&
    state.code === "unauthenticated" &&
    Boolean(state.signInHref);

  useEffect(() => {
    if (sessionExpired && state.status === "error" && state.signInHref) {
      // The invite-return cookie already restores this page after sign-in.
      router.replace(state.signInHref);
    }
  }, [sessionExpired, router, state]);

  const failure =
    state.status === "error" && !sessionExpired
      ? failureCopy(state.code, organizationName)
      : null;

  return (
    <div className="flex flex-col gap-4">
      {failure ? (
        <InlineNotice tone="error" title={failure.title}>
          {failure.body}
        </InlineNotice>
      ) : null}

      {failure?.terminal ? (
        <Link
          href={GO_TO_ORGANISATIONS_HREF}
          className="inline-flex h-9 w-full items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        >
          {GO_TO_ORGANISATIONS_LABEL}
        </Link>
      ) : (
        <form action={formAction} className="flex flex-col gap-3">
          <input type="hidden" name="token" value={token} />
          <Button
            type="submit"
            disabled={isPending}
            aria-busy={isPending}
            className="w-full [@media(pointer:coarse)]:h-11"
          >
            {isPending ? (
              <Spinner
                role="presentation"
                aria-hidden="true"
                aria-label={undefined}
                className="size-4 border-border border-t-primary-foreground"
              />
            ) : null}
            {isPending
              ? "Accepting invitation"
              : failure
                ? "Try again"
                : "Accept invitation"}
          </Button>
          {isPending ? (
            <>
              <p className="text-center text-[13px] leading-5 text-muted-foreground">
                This takes a moment. Keep this page open.
              </p>
              <p role="status" className="sr-only">
                Accepting invitation.
              </p>
            </>
          ) : null}
        </form>
      )}
    </div>
  );
}
