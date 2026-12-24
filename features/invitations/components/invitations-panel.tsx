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
import { useLocale, useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CopyField } from "@/components/shared/copy-field";
import { InlineNotice } from "@/components/shared/inline-notice";
import { isolateLtrOnRtl } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import {
  regenerateInvitationAction,
  revokeInvitationAction,
  type RegenerateInvitationActionState,
  type RevokeInvitationActionState,
} from "@/features/invitations/actions";
import type { InvitationRole } from "@/features/invitations/schemas";
import { RevokeInvitationDialog } from "./revoke-invitation-dialog";

export type IssuedInvitationLink = {
  id: string;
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
  revokeSuccess: string | null;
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
  const t = useTranslations();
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
    setRevokeSuccess(null);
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
          id: result.invitation.id,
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

    const revokedId = revokeTarget.id;
    const formData = new FormData();
    formData.set("organizationId", organizationId);
    formData.set("invitationId", revokedId);

    startRevokeTransition(async () => {
      const result = await revokeInvitationAction(IDLE_REVOKE, formData);

      if (result.status === "success") {
        setRevokeTarget(null);
        setRevokeNotice(null);
        setIssued((current) => (current?.id === revokedId ? null : current));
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
    () => ({
      issued,
      revokeSuccess,
      requestResend,
      showIssuedLink,
      requestRevoke,
    }),
    [issued, revokeSuccess, requestResend, showIssuedLink, requestRevoke],
  );

  return (
    <InvitationsPanelContext.Provider value={contextValue}>
      {children}

      <AlertDialog open={resendTarget !== null} onOpenChange={handleOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("Invitations.resend.dialogTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("Invitations.resend.dialogBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {resendNotice ? (
            <p role="alert" className="text-[13px] leading-5 text-destructive">
              {resendNotice}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resending}>
              {t("Common.actions.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              onClick={confirmResend}
              disabled={resending}
            >
              {resending
                ? t("Invitations.resend.pending")
                : t("Invitations.resend.confirm")}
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

// The one-time link panel. It renders only while this page instance still
// holds the issued result; a reload returns to the list with no link.
export function InvitationLinkCard({
  issued,
}: {
  issued: IssuedInvitationLink;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const created = issued.kind === "created";

  return (
    <div
      data-issued-link
      className="flex w-full min-w-0 flex-1 flex-col gap-4 rounded-xl border border-border bg-card p-4 md:p-6"
    >
      <InlineNotice
        tone="success"
        title={
          created
            ? t("Invitations.link.createdTitle")
            : t("Invitations.link.resentTitle")
        }
      >
        {created
          ? t("Invitations.link.createdBody")
          : t("Invitations.link.resentBody")}
      </InlineNotice>
      <p className="text-base leading-[1.65] break-words text-foreground">
        {t("Invitations.link.for", {
          email: isolateLtrOnRtl(issued.email, rtl),
          role: t(ROLE_LABEL_KEYS[issued.role]),
        })}
      </p>
      <CopyField label={t("Invitations.link.label")} value={issued.link} />
    </div>
  );
}
