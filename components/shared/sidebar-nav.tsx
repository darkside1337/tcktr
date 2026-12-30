"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Inbox,
  LayoutDashboard,
  Mail,
  ScrollText,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";

type NavEntry = {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  // The dashboard root is a prefix of every staff path, so it matches only
  // its own URL; the queue is a section and stays current on its subpaths.
  exact?: boolean;
  disabledReason?: string;
};

type SidebarNavProps = {
  organizationSlug: string;
  // Two instances can render at once (desktop rail and phone sheet), so the
  // described-by ids must be unique per instance.
  idPrefix: string;
  // Owners and admins see the live Settings, Invitations and Audit log
  // entries; all active staff see the live Members entry.
  canManageOrganization: boolean;
  // "drawer" is the phone navigation: the frame's 16px inset and the account
  // row in the foot. "rail" is the desktop 200px rail.
  variant?: "rail" | "drawer";
  // The drawer's account row (identity + sign-out menu), supplied by the layout.
  account?: React.ReactNode;
  className?: string;
};

function SidebarNavItem({
  entry,
  idPrefix,
  pathname,
}: {
  entry: NavEntry;
  idPrefix: string;
  pathname: string;
}) {
  const Icon = entry.icon;
  const reasonId = `${idPrefix}-${entry.key}-reason`;
  const base =
    "flex h-9 w-full items-center gap-2 rounded-md px-2 text-[13px] leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus [@media(pointer:coarse)]:h-11";

  if (entry.disabledReason) {
    return (
      <>
        <button
          type="button"
          aria-disabled="true"
          aria-describedby={reasonId}
          className={cn(base, "cursor-not-allowed text-disabled")}
        >
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{entry.label}</span>
        </button>
        <span id={reasonId} className="sr-only">
          {entry.disabledReason}
        </span>
      </>
    );
  }

  // The current screen comes from the pathname, never a hardcoded item.
  const active =
    entry.href !== undefined &&
    (pathname === entry.href ||
      (!entry.exact && pathname.startsWith(`${entry.href}/`)));

  return (
    <Link
      href={entry.href ?? "#"}
      aria-current={active ? "page" : undefined}
      className={cn(
        base,
        "text-muted-foreground hover:bg-muted hover:text-foreground",
        active && "bg-secondary font-medium text-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 truncate">{entry.label}</span>
    </Link>
  );
}

// The staff rail: grouped destinations plus a foot. Items whose screen does not
// exist yet stay visible, muted and described, never hidden and never enabled.
export function SidebarNav({
  organizationSlug,
  idPrefix,
  canManageOrganization,
  variant = "rail",
  account,
  className,
}: SidebarNavProps) {
  const t = useTranslations("Common.nav");
  const pathname = usePathname() ?? "";
  const mode = useWorkspaceMode();
  const queueHref = workspacePath(mode, organizationSlug, "/tickets");
  const membersHref = workspacePath(mode, organizationSlug, "/members");
  const invitationsHref = workspacePath(mode, organizationSlug, "/invitations");
  const auditHref = workspacePath(mode, organizationSlug, "/audit");
  const settingsHref = workspacePath(mode, organizationSlug, "/settings");

  const workspace: NavEntry[] = [
    {
      key: "dashboard",
      label: t("dashboard"),
      icon: LayoutDashboard,
      href: workspacePath(mode, organizationSlug),
      exact: true,
    },
    {
      key: "queue",
      label: t("queue"),
      icon: Inbox,
      href: queueHref,
    },
  ];

  const invitations: NavEntry = {
    key: "invitations",
    label: t("invitations"),
    icon: Mail,
    ...(canManageOrganization
      ? { href: invitationsHref }
      : { disabledReason: t("invitationsDenied") }),
  };

  const organisation: NavEntry[] = [
    {
      key: "members",
      label: t("members"),
      icon: Users,
      href: membersHref,
    },
    invitations,
    {
      key: "audit",
      label: t("auditLog"),
      icon: ScrollText,
      ...(canManageOrganization
        ? { href: auditHref }
        : { disabledReason: t("auditDenied") }),
    },
  ];

  const settings: NavEntry = {
    key: "settings",
    label: t("settings"),
    icon: Settings,
    href: settingsHref,
  };

  return (
    <nav
      aria-label={t("staffNavigation")}
      className={cn(
        "flex h-full flex-col gap-4",
        variant === "drawer" ? "p-4" : "p-2",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <p className="px-2 text-[13px] leading-5 font-medium text-muted-foreground">
          {t("workspace")}
        </p>
        {workspace.map((entry) => (
          <SidebarNavItem
            key={entry.key}
            entry={entry}
            idPrefix={idPrefix}
            pathname={pathname}
          />
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <p className="px-2 text-[13px] leading-5 font-medium text-muted-foreground">
          {t("organisation")}
        </p>
        {organisation.map((entry) => (
          <SidebarNavItem
            key={entry.key}
            entry={entry}
            idPrefix={idPrefix}
            pathname={pathname}
          />
        ))}
      </div>
      {canManageOrganization || account ? (
        <div
          className={cn(
            "mt-auto flex flex-col gap-1 border-t border-border",
            variant === "drawer" ? "pt-3" : "pt-2",
          )}
        >
          {canManageOrganization ? (
            <SidebarNavItem
              entry={settings}
              idPrefix={idPrefix}
              pathname={pathname}
            />
          ) : null}
          {account}
        </div>
      ) : null}
    </nav>
  );
}
