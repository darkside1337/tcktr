"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { InlineNotice } from "@/components/shared/inline-notice";
import {
  ACCEPTANCE_OUTCOMES,
  acceptanceTitle,
  type AcceptanceOutcome,
  type AcceptanceOutcomeCode,
} from "@/features/invitations/domain/invitation";
import {
  acceptInvitationAction,
  type AcceptInvitationActionErrorCode,
  type AcceptInvitationActionState,
} from "@/features/invitations/actions";

const INITIAL_STATE: AcceptInvitationActionState = { status: "idle" };

const GO_TO_ORGANISATIONS_HREF = "/organisations";
const GO_TO_ORGANISATIONS_LABEL = "Go to organisations";
const FINISH_DELETION_HREF = "/account/delete";
const FINISH_DELETION_LABEL = "Finish deleting your account";

type FailureCopy = {
  title: string;
  body: string;
  terminal: boolean;
  terminalHref: string;
  terminalLabel: string;
};

// Each typed conflict uses its shared acceptance copy; an unknown failure is
// the generic retry. The returned state's token is never rendered.
function failureCopy(
  code: AcceptInvitationActionErrorCode,
  organizationName: string,
): FailureCopy {
  if (code === "profile-deleted") {
    return {
      title: "Account deletion is incomplete",
      body: "Finish deleting your account before accepting an invitation.",
      terminal: true,
      terminalHref: FINISH_DELETION_HREF,
      terminalLabel: FINISH_DELETION_LABEL,
    };
  }

  const outcome: AcceptanceOutcome | undefined =
    ACCEPTANCE_OUTCOMES[code as AcceptanceOutcomeCode];

  if (!outcome) {
    return {
      title: "The invitation could not be accepted",
      body: "Nothing was changed. Try again.",
      terminal: false,
      terminalHref: GO_TO_ORGANISATIONS_HREF,
      terminalLabel: GO_TO_ORGANISATIONS_LABEL,
    };
  }

  const title = acceptanceTitle(outcome, organizationName);
  // The server notice repeats the title for assigned tickets; the heading
  // already renders it, so the body keeps only the sentence after it.
  const body = outcome.body.startsWith(title)
    ? outcome.body.slice(title.length).replace(/^[.\s]+/, "")
    : outcome.body;

  return {
    title,
    body,
    terminal: true,
    terminalHref: GO_TO_ORGANISATIONS_HREF,
    terminalLabel: GO_TO_ORGANISATIONS_LABEL,
  };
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

  const failure =
    state.status === "error" ? failureCopy(state.code, organizationName) : null;

  const submitLabel = isPending
    ? "Accepting invitation"
    : failure
      ? "Try again"
      : "Accept invitation";

  return (
    <div className="flex flex-col gap-4">
      {failure ? (
        <InlineNotice tone="error" title={failure.title}>
          {failure.body}
        </InlineNotice>
      ) : null}

      {failure?.terminal ? (
        <Link
          href={failure.terminalHref}
          className="inline-flex h-9 w-full items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        >
          {failure.terminalLabel}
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
            {submitLabel}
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
