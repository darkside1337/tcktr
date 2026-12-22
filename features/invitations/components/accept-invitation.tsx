"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { InlineNotice } from "@/components/shared/inline-notice";
import {
  ACCEPTANCE_OUTCOMES,
  type AcceptanceOutcomeCode,
} from "@/features/invitations/domain/invitation";
import {
  acceptInvitationAction,
  type AcceptInvitationActionErrorCode,
  type AcceptInvitationActionState,
} from "@/features/invitations/actions";
import {
  OUTCOME_BODY_KEYS,
  OUTCOME_TITLE_KEYS,
} from "@/features/invitations/components/invite-acceptance-copy";
import type { MessageTranslator } from "@/lib/i18n/error-message";

const INITIAL_STATE: AcceptInvitationActionState = { status: "idle" };

const GO_TO_ORGANISATIONS_HREF = "/organisations";
const FINISH_DELETION_HREF = "/account/delete";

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
  t: MessageTranslator,
): FailureCopy {
  if (code === "profile-deleted") {
    return {
      title: t("InviteAcceptance.failure.profileDeletedTitle"),
      body: t("InviteAcceptance.failure.profileDeletedBody"),
      terminal: true,
      terminalHref: FINISH_DELETION_HREF,
      terminalLabel: t("InviteAcceptance.finishDeletion"),
    };
  }

  const outcomeCode = code as AcceptanceOutcomeCode;

  // The error code also covers non-outcome failures (validation, unknown, …),
  // so membership in the outcome map is still checked at runtime.
  if (!ACCEPTANCE_OUTCOMES[outcomeCode]) {
    return {
      title: t("InviteAcceptance.failure.unknownTitle"),
      body: t("InviteAcceptance.failure.unknownBody"),
      terminal: false,
      terminalHref: GO_TO_ORGANISATIONS_HREF,
      terminalLabel: t("InviteAcceptance.goToOrganisations"),
    };
  }

  const title = t(OUTCOME_TITLE_KEYS[outcomeCode], { organizationName });
  const fullBody = t(OUTCOME_BODY_KEYS[outcomeCode], { organizationName });
  // The server notice repeats the title for assigned tickets; the heading
  // already renders it, so the body keeps only the sentence after it.
  const body = fullBody.startsWith(title)
    ? fullBody.slice(title.length).replace(/^[.\s]+/, "")
    : fullBody;

  return {
    title,
    body,
    terminal: true,
    terminalHref: GO_TO_ORGANISATIONS_HREF,
    terminalLabel: t("InviteAcceptance.goToOrganisations"),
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
  const t = useTranslations();
  const [state, formAction, isPending] = useActionState(
    acceptInvitationAction,
    INITIAL_STATE,
  );

  const failure =
    state.status === "error"
      ? failureCopy(state.code, organizationName, t)
      : null;

  const submitLabel = isPending
    ? t("InviteAcceptance.accept.pending")
    : failure
      ? t("InviteAcceptance.accept.tryAgain")
      : t("InviteAcceptance.accept.action");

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
                {t("InviteAcceptance.accept.keepOpen")}
              </p>
              <p role="status" className="sr-only">
                {t("InviteAcceptance.accept.pendingAnnouncement")}
              </p>
            </>
          ) : null}
        </form>
      )}
    </div>
  );
}
