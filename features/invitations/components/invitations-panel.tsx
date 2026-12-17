"use client";

import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../../components/ui/alert-dialog";
import { CopyField } from "../../../components/shared/copy-field";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { ROLE_LABELS } from "../../../lib/permissions/roles";
import {
  regenerateInvitationAction,
  revokeInvitationAction,
  type RegenerateInvitationActionState,
  type RevokeInvitationActionState,
} from "../actions";
import type { InvitationRole } from "../schemas";
import { RevokeInvitationDialog } from "./revoke-invitation-dialog";
import { InvitationRevokedNotice } from "./revoke-invitation-notice";

export type IssuedInvitationLink = {
  kind: "created" | "resent";
  link: string;
  email: string;
  role: InvitationRole;
};

type ResendInvitation = {
  id: string;
  email: string;
  role: InvitationRole;
};

type RevokeInvitation = {
  id: string;
  email: string;
};

type InvitationsPanelContextValue = {
  issued: IssuedInvitationLink | null;
  requestResend: (invitation: ResendInvitation) => void;
  showIssuedLink: (result: IssuedInvitationLink) => void;
  requestRevoke: (invitation: RevokeInvitation) => void;
};

const IDLE_REVOKE: RevokeInvitationActionState = { status: "idle" };

const InvitationsPanelContext =
  createContext<InvitationsPanelContextValue | null>(null);

const IDLE: RegenerateInvitationActionState = { status: "idle" };

export function useInvitationsPanel(): InvitationsPanelContextValue {
  const value = use(InvitationsPanelContext);
  if (!value) {
    throw new Error("useInvitationsPanel must be used inside InvitationsPanel");
  }
  return value;
}

// One client provider around Server Component children. It owns only the
// one-time link, the returned resend notice and the single shared AlertDialog;
// the list stays server-rendered and never sends its rows across the boundary.
export function InvitationsPanel({
  organizationId,
  children,
}: {
  organizationId: string;
  children?: ReactNode;
}) {
  const [issued, setIssued] = useState<IssuedInvitationLink | null>(null);
  const [resendTarget, setResendTarget] = useState<ResendInvitation | null>(
    null,
  );
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [resending, startTransition] = useTransition();
  const [revokeTarget, setRevokeTarget] = useState<RevokeInvitation | null>(
    null,
  );
  const [revokeNotice, setRevokeNotice] = useState<string | null>(null);
  const [revokeSuccess, setRevokeSuccess] = useState<string | null>(null);
  const [revoking, startRevokeTransition] = useTransition();

  const showIssuedLink = useCallback((result: IssuedInvitationLink) => {
    setIssued(result);
  }, []);

  const requestResend = useCallback((invitation: ResendInvitation) => {
    setResendNotice(null);
    setResendTarget(invitation);
  }, []);

  const requestRevoke = useCallback((invitation: RevokeInvitation) => {
    setRevokeNotice(null);
    setRevokeSuccess(null);
    setRevokeTarget(invitation);
  }, []);

  function handleOpenChange(open: boolean) {
    if (!open && !resending) {
      setResendTarget(null);
      setResendNotice(null);
    }
  }

  function handleRevokeOpenChange(open: boolean) {
    if (!open && !revoking) {
      setRevokeTarget(null);
      setRevokeNotice(null);
    }
  }

  function confirmResend() {
    if (!resendTarget || resending) return;

    const formData = new FormData();
    formData.set("organizationId", organizationId);
    formData.set("invitationId", resendTarget.id);

    startTransition(async () => {
      const result = await regenerateInvitationAction(IDLE, formData);

      if (result.status === "success") {
        setResendTarget(null);
        setResendNotice(null);
        showIssuedLink({
          kind: "resent",
          link: result.link,
          email: result.invitation.email,
          role: result.invitation.role,
        });
        return;
      }

      if (result.status === "error") {
        // Keep the list and the dialog; the action's notice is the recovery.
        setResendNotice(result.notice);
      }
    });
  }

  function confirmRevoke() {
    if (!revokeTarget || revoking) return;

    const formData = new FormData();
    formData.set("organizationId", organizationId);
    formData.set("invitationId", revokeTarget.id);

    startRevokeTransition(async () => {
      const result = await revokeInvitationAction(IDLE_REVOKE, formData);

      if (result.status === "success") {
        setRevokeTarget(null);
        setRevokeNotice(null);
        setRevokeSuccess(result.email);
        return;
      }

      if (result.status === "error") {
        // Keep the list and the dialog; the action's notice is the recovery.
        setRevokeNotice(result.notice);
      }
    });
  }

  const contextValue = useMemo(
    () => ({ issued, requestResend, showIssuedLink, requestRevoke }),
    [issued, requestResend, showIssuedLink, requestRevoke],
  );

  return (
    <InvitationsPanelContext.Provider value={contextValue}>
      {revokeSuccess ? (
        <div className="mb-6">
          <InvitationRevokedNotice email={revokeSuccess} />
        </div>
      ) : null}
      {children}

      <AlertDialog open={resendTarget !== null} onOpenChange={handleOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resend invitation?</AlertDialogTitle>
            <AlertDialogDescription>
              The current link stops working immediately. Only the new link will
              work.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {resendNotice ? (
            <p role="alert" className="text-[13px] leading-5 text-destructive">
              {resendNotice}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              onClick={confirmResend}
              disabled={resending}
            >
              {resending ? "Resending…" : "Resend invitation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <RevokeInvitationDialog
        open={revokeTarget !== null}
        email={revokeTarget?.email ?? ""}
        notice={revokeNotice}
        pending={revoking}
        onOpenChange={handleRevokeOpenChange}
        onConfirm={confirmRevoke}
      />
    </InvitationsPanelContext.Provider>
  );
}

// The one-time link region. It renders only while this page instance still
// holds the issued result; a reload returns to the list with no link.
export function InvitationLinkNotice() {
  const { issued } = useInvitationsPanel();
  if (!issued) return null;

  const created = issued.kind === "created";

  return (
    <div
      data-issued-link
      className="flex w-full min-w-0 flex-1 flex-col gap-4 rounded-xl border border-border bg-card p-4 md:p-6"
    >
      <InlineNotice
        tone="success"
        title={created ? "Invitation created" : "Invitation resent"}
      >
        {created
          ? "Copy this link now. It is shown once and cannot be retrieved."
          : "Copy the new link now. The previous link no longer works."}{" "}
        Invitation for {issued.email} as {ROLE_LABELS[issued.role]}.
      </InlineNotice>
      <CopyField label="Invitation link" value={issued.link} />
    </div>
  );
}
