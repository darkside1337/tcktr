import type { MessageTranslator } from "@/lib/i18n/error-message";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";

export type MemberActionTarget = {
  membershipId: string;
  displayName: string;
  role: OrganizationRole;
  status: MembershipStatus;
};

export type MemberActionKind =
  | { type: "role"; role: "admin" | "agent" }
  | { type: "status"; action: "suspend" | "remove" | "reactivate" };

export type MemberActionPrompt = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
};

export type MemberSuccessMessage =
  "role_changed" | "suspended" | "removed" | "reactivated";

// Member names are user content inside a translated sentence. The caller
// supplies the isolation (auto-isolate only on the RTL path), so English stays
// byte-identical and a mixed-script name cannot reorder the Arabic sentence.
export type IsolateText = (value: string) => string;

const identity: IsolateText = (value) => value;

export function memberActionPrompt(
  t: MessageTranslator,
  target: MemberActionTarget,
  action: MemberActionKind,
  isolate: IsolateText = identity,
): MemberActionPrompt {
  const name = isolate(target.displayName);

  if (action.type === "role") {
    if (action.role === "admin") {
      return {
        title: t("Members.prompt.changeRole.title", { name }),
        description: t("Members.prompt.changeRole.adminDescription", { name }),
        confirmLabel: t("Members.prompt.changeRole.adminConfirm"),
        destructive: false,
      };
    }

    return {
      title: t("Members.prompt.changeRole.title", { name }),
      description: t("Members.prompt.changeRole.agentDescription"),
      confirmLabel: t("Members.prompt.changeRole.agentConfirm"),
      destructive: false,
    };
  }

  switch (action.action) {
    case "suspend":
      return {
        title: t("Members.prompt.suspend.title", { name }),
        description: t("Members.prompt.suspend.description", { name }),
        confirmLabel: t("Members.prompt.suspend.confirm"),
        destructive: true,
      };
    case "remove":
      return {
        title: t("Members.prompt.remove.title", { name }),
        description: t("Members.prompt.remove.description", { name }),
        confirmLabel: t("Members.prompt.remove.confirm", { name }),
        destructive: true,
      };
    case "reactivate":
      return {
        title: t("Members.prompt.reactivate.title", { name }),
        description: t("Members.prompt.reactivate.description", { name }),
        confirmLabel: t("Members.prompt.reactivate.confirm"),
        destructive: false,
      };
  }
}

export function memberSuccessNotice(
  t: MessageTranslator,
  message: MemberSuccessMessage,
  member: { displayName: string; role: OrganizationRole },
  isolate: IsolateText = identity,
): { title: string; body: string } {
  const name = isolate(member.displayName);

  switch (message) {
    case "role_changed":
      return {
        title: t("Members.notice.roleChanged.title"),
        body: t("Members.notice.roleChanged.body", {
          name,
          role: member.role,
        }),
      };
    case "suspended":
      return {
        title: t("Members.notice.suspended.title"),
        body: t("Members.notice.suspended.body", { name }),
      };
    case "removed":
      return {
        title: t("Members.notice.removed.title"),
        body: t("Members.notice.removed.body", { name }),
      };
    case "reactivated":
      return {
        title: t("Members.notice.reactivated.title"),
        body: t("Members.notice.reactivated.body", { name }),
      };
  }
}
