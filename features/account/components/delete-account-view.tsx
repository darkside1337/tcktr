import Link from "next/link";
import { AuthShell } from "../../../components/shared/auth-shell";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import type { DeleteAccountActionState } from "../actions";
import { matchesDeletionConfirmation } from "../domain";
import { AccountDeletionOwnerBlock } from "./owner-block";

const CONFIRMATION_ID = "delete-account-confirmation";
const CONFIRMATION_HELP_ID = "delete-account-confirmation-help";
const CONFIRMATION_ERROR_ID = "delete-account-confirmation-error";

export type DeleteAccountViewProps = {
  email: string;
  ownerOrganizationNames?: readonly string[];
  isDeleted?: boolean;
  state?: DeleteAccountActionState;
  confirmation?: string;
  pending?: boolean;
  onConfirmationChange?: (value: string) => void;
  formAction?: React.ComponentProps<"form">["action"];
};

export function DeleteAccountView({
  email,
  ownerOrganizationNames = [],
  isDeleted = false,
  state = { status: "idle" },
  confirmation = "",
  pending = false,
  onConfirmationChange,
  formAction,
}: DeleteAccountViewProps) {
  const ownerBlockedNames =
    state.status === "error" && state.code === "owner-blocked"
      ? (state.organizationNames ?? [])
      : ownerOrganizationNames;
  const ownerBlocked = ownerBlockedNames.length > 0;
  const validation =
    state.status === "error" && state.code === "validation" ? state : null;
  const session =
    state.status === "error" && state.code === "unauthenticated" ? state : null;
  const incomplete =
    state.status === "error" && state.code === "deletion-incomplete";
  // A deleted profile whose Auth user survived, or a deletion that committed
  // but could not remove the identity, both continue in the recovery flow.
  const recovery = isDeleted || incomplete;
  const failure =
    state.status === "error" &&
    (state.code === "unknown" || state.code === "deletion-incomplete")
      ? state
      : null;
  const fieldError = validation?.fieldErrors.confirmation;
  const describedBy = `${CONFIRMATION_HELP_ID}${
    fieldError ? ` ${CONFIRMATION_ERROR_ID}` : ""
  }`;
  const canDelete =
    matchesDeletionConfirmation(confirmation, email) && !pending && !session;
  const warning = recovery ? (
    <div className="flex flex-col gap-3">
      <p className="text-base leading-[1.65] text-foreground">
        Your profile, memberships, sent invitations and ticket assignments are
        already cleared. Your sign-in still exists, so this account is not fully
        deleted yet.
      </p>
      <p className="text-base leading-[1.65] text-muted-foreground">
        Tickets, replies, internal notes, attachments and audit history stay,
        with your name shown as Deleted User.
      </p>
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      <p className="text-base leading-[1.65] text-foreground">
        Your sign-in, display name, avatar and memberships are deleted. Assigned
        tickets become unassigned, and invitations you sent are revoked.
      </p>
      <p className="text-base leading-[1.65] text-muted-foreground">
        Tickets, replies, internal notes, attachments and audit history stay,
        with your name shown as Deleted User.
      </p>
    </div>
  );

  return (
    <AuthShell width="state" skipLabel="Skip to content">
      <div
        id="auth-card"
        tabIndex={-1}
        data-delete-page
        className="flex flex-col gap-6 outline-none"
      >
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6">
          <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
            {recovery ? "Finish deleting your account" : "Delete account"}
          </h1>

          {warning}

          {ownerBlocked ? (
            <>
              <AccountDeletionOwnerBlock
                organizationNames={ownerBlockedNames}
              />
              <div className="flex justify-end gap-2">
                <Link
                  href={recovery ? "/organisations" : "/account"}
                  className={buttonVariants({
                    variant: "outline",
                    className: "pointer-coarse:h-10",
                  })}
                >
                  {recovery ? "Go to organisations" : "Back to account"}
                </Link>
              </div>
            </>
          ) : (
            <form
              action={formAction}
              noValidate
              className="flex flex-col gap-4"
            >
              {session ? (
                <InlineNotice
                  tone="warning"
                  title={session.notice}
                  action={
                    <a
                      href={`/login?reason=session-expired&next=${encodeURIComponent("/account/delete")}`}
                      className="inline-flex h-8 items-center rounded-full border border-input px-3 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:h-11"
                    >
                      Sign in
                    </a>
                  }
                />
              ) : null}

              {failure ? (
                <InlineNotice
                  tone="error"
                  title={
                    recovery
                      ? "Deletion did not finish"
                      : "Account could not be deleted"
                  }
                  action={
                    recovery ? undefined : (
                      <Button type="submit" variant="outline" size="sm">
                        Try again
                      </Button>
                    )
                  }
                >
                  {failure.notice}
                </InlineNotice>
              ) : null}

              {pending ? (
                <div className="flex flex-col gap-2">
                  <p className="text-base leading-[1.65] font-medium text-foreground">
                    {email}
                  </p>
                  <p className="text-[13px] leading-5 text-muted-foreground">
                    This cannot be undone.
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled
                      aria-busy="true"
                      className="pointer-coarse:h-11"
                    >
                      {recovery ? "Finishing deletion" : "Deleting account"}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={CONFIRMATION_ID}>
                      Type {email} to confirm
                    </Label>
                    <Input
                      id={CONFIRMATION_ID}
                      name="confirmation"
                      value={confirmation}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-invalid={fieldError ? true : undefined}
                      aria-describedby={describedBy}
                      onChange={(event) =>
                        onConfirmationChange?.(event.target.value)
                      }
                    />
                    <p
                      id={CONFIRMATION_HELP_ID}
                      className="text-[13px] leading-5 text-muted-foreground"
                    >
                      The address must match exactly. Delete account stays held
                      until it does.
                    </p>
                    {fieldError ? (
                      <p
                        id={CONFIRMATION_ERROR_ID}
                        role="alert"
                        className="text-[13px] leading-5 text-destructive"
                      >
                        {fieldError}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex justify-end gap-2">
                    {recovery ? null : (
                      <Link
                        href="/account"
                        className={buttonVariants({
                          variant: "outline",
                          className: "pointer-coarse:h-10",
                        })}
                      >
                        Cancel
                      </Link>
                    )}
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={!canDelete}
                      className="pointer-coarse:h-10"
                    >
                      {recovery ? "Finish deleting" : "Delete account"}
                    </Button>
                  </div>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
