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
import { bidiIsolatorsFor } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
import {
  buildMemberListHref,
  type MemberListFilters,
} from "@/features/members/schemas";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  changeMemberRoleAction,
  changeMemberStatusAction,
  demoChangeMemberRoleAction,
  demoChangeMemberStatusAction,
} from "@/features/members/actions";
import { MemberActionDialog } from "./member-action-dialog";
import {
  memberActionPrompt,
  memberSuccessNotice,
  type MemberActionTarget,
} from "./member-action-copy";
import { MemberNoticesView, type MemberNotice } from "./member-notices";

export type MemberActionRequest =
  | {
      type: "role";
      target: MemberActionTarget;
      role: "admin" | "agent";
    }
  | {
      type: "status";
      target: MemberActionTarget;
      action: "suspend" | "remove" | "reactivate";
    };

type MembersPanelContextValue = {
  requestAction: (request: MemberActionRequest) => void;
  notice: MemberNotice | null;
  reloadHref: string;
};

const MembersPanelContext = createContext<MembersPanelContextValue | null>(
  null,
);

const IDLE = { status: "idle" } as const;

export function useMembersPanel(): MembersPanelContextValue {
  const value = use(MembersPanelContext);
  if (!value) {
    throw new Error("useMembersPanel must be used inside MembersPanel");
  }
  return value;
}

type MembersPanelProps = {
  organizationId: string;
  organizationSlug: string;
  filters: MemberListFilters;
  readOnly?: boolean;
  children?: ReactNode;
};

// One client provider around the Server Component list. It owns the shared
// confirmation dialog and the returned success/conflict notice; rows stay
// server-rendered and submit only their identity and expected values.
export function MembersPanel({
  organizationId,
  organizationSlug,
  filters,
  readOnly = false,
  children,
}: MembersPanelProps) {
  const t = useTranslations();
  const mode = useWorkspaceMode();
  // Member names are user content inside the sentence: isolated only on the
  // RTL path so English output stays byte-identical.
  const isolate = bidiIsolatorsFor(isRtlLocale(useLocale())).auto;
  const [request, setRequest] = useState<MemberActionRequest | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<MemberNotice | null>(null);
  const [pending, startTransition] = useTransition();

  const reloadHref = buildMemberListHref(organizationSlug, filters, mode);

  const requestAction = useCallback(
    (next: MemberActionRequest) => {
      if (readOnly) return;
      setDialogError(null);
      setNotice(null);
      setRequest(next);
    },
    [readOnly],
  );

  function handleOpenChange(open: boolean) {
    if (!open && !pending) {
      setRequest(null);
      setDialogError(null);
    }
  }

  function confirmAction() {
    if (readOnly || !request || pending) return;

    const formData = new FormData();
    formData.set("organizationId", organizationId);
    formData.set("membershipId", request.target.membershipId);

    if (request.type === "role") {
      formData.set("role", request.role);
      formData.set(
        "expectedRole",
        request.target.role === "admin" ? "admin" : "agent",
      );
    } else {
      formData.set("action", request.action);
      formData.set("expectedStatus", request.target.status);
    }

    startTransition(async () => {
      const result =
        request.type === "role"
          ? await (
              mode === "demo"
                ? demoChangeMemberRoleAction
                : changeMemberRoleAction
            )(IDLE, formData)
          : await (
              mode === "demo"
                ? demoChangeMemberStatusAction
                : changeMemberStatusAction
            )(IDLE, formData);

      if (result.status === "success") {
        setRequest(null);
        setDialogError(null);
        setNotice({
          kind: "success",
          ...memberSuccessNotice(t, result.message, result.member, isolate),
        });
        return;
      }

      if (result.status === "error") {
        if (result.code === "conflict") {
          setRequest(null);
          setDialogError(null);
          setNotice({ kind: "conflict" });
          return;
        }

        setDialogError(result.notice);
      }
    });
  }

  const prompt = request
    ? memberActionPrompt(
        t,
        request.target,
        request.type === "role"
          ? { type: "role", role: request.role }
          : { type: "status", action: request.action },
        isolate,
      )
    : null;

  const contextValue = useMemo(
    () => ({ requestAction, notice, reloadHref }),
    [requestAction, notice, reloadHref],
  );

  return (
    <MembersPanelContext.Provider value={contextValue}>
      {children}
      <MemberActionDialog
        open={request !== null}
        prompt={prompt}
        error={dialogError}
        pending={pending}
        onOpenChange={handleOpenChange}
        onConfirm={confirmAction}
      />
    </MembersPanelContext.Provider>
  );
}

export function MemberNotices() {
  const { notice, reloadHref } = useMembersPanel();
  if (!notice) return null;

  return (
    <div className="mb-4">
      <MemberNoticesView notice={notice} reloadHref={reloadHref} />
    </div>
  );
}
