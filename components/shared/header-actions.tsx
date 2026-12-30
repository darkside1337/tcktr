"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { AutoIsolate, bidiIsolatorsFor } from "@/lib/i18n/bidi";
import { useAppLocale } from "@/lib/i18n/use-app-locale";
import { useSignOut } from "@/lib/auth/use-sign-out";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function initialsFor(name: string | undefined, email: string): string {
  const source = name?.trim() || email;
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  const letters =
    words.length > 1 ? `${words[0][0]}${words[1][0]}` : source.slice(0, 2);
  return letters.toUpperCase() || "?";
}

// The organisation switch link, shared by the staff phone sheet, the staff bar
// and the customer header. Only the layout classes differ between placements.
export function OrganisationSwitchLink({
  organizationName,
  roleLabel,
  className,
}: {
  organizationName: string;
  roleLabel: string;
  className: string;
}) {
  const t = useTranslations("Common");
  const mode = useWorkspaceMode();

  return (
    <Link
      href={mode === "demo" ? "/demo" : "/organisations"}
      className={className}
    >
      <AutoIsolate className="truncate text-base font-semibold">
        {organizationName}
      </AutoIsolate>
      <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-border px-2 text-[13px] leading-5 font-medium text-muted-foreground max-md:px-1.5">
        {roleLabel}
      </span>
      <ChevronDown
        aria-hidden="true"
        className="size-3 shrink-0 text-muted-foreground"
      />
      <span className="sr-only">{t("header.switchOrganisation")}</span>
    </Link>
  );
}

// The shared bell and account block. Both headers render it; only the
// surrounding chrome differs. "compact" is the header chip; "drawer" is the
// phone drawer's full-width identity row (avatar, name, email) that opens the
// same menu, so sign-out cannot drift between them.
export function HeaderActions({
  userEmail,
  userName,
  variant = "compact",
  avatarOnly = false,
  notificationBell,
  accountLabelTarget,
}: {
  userEmail: string;
  userName?: string;
  variant?: "compact" | "drawer";
  // The customer bar shows the avatar alone; the staff bar keeps the chevron.
  avatarOnly?: boolean;
  // S-09's live bell, composed by the server shell that read the unread count.
  // The drawer omits it: the bar already mounts one, and a second would open a
  // second Realtime channel while the sheet is open.
  notificationBell?: React.ReactNode;
  // Optional persona name prepended to the visible initials in the compact
  // trigger's accessible name; other callers keep the initials alone.
  accountLabelTarget?: string;
}) {
  const t = useTranslations("Common");
  const mode = useWorkspaceMode();
  const { pending: signingOut, signOut } = useSignOut();
  const initials = initialsFor(userName, userEmail);
  const trimmedTarget = accountLabelTarget?.trim();
  // The visible avatar initials stay in the accessible name so WCAG 2.5.3
  // holds; a plain space (not parentheses, which axe strips) keeps them a word.
  const labelTarget =
    trimmedTarget && trimmedTarget.toLowerCase() !== initials.toLowerCase()
      ? `${trimmedTarget} ${initials}`
      : initials;
  // Isolating an interpolation only matters when the sentence runs RTL;
  // English keeps its exact output.
  const { auto, ltr } = bidiIsolatorsFor(useAppLocale() === "ar");
  const drawerTarget = [
    auto(initials),
    userName ? auto(userName) : null,
    ltr(userEmail),
  ]
    .filter(Boolean)
    .join(", ");

  if (mode === "demo") {
    // Demo chrome never exposes real account/organisation mutations.
    if (variant === "drawer") {
      return (
        <span
          role="group"
          aria-label={t("accountMenu.label", { target: drawerTarget })}
          className="flex min-h-14 w-full items-center gap-2 rounded-md p-2 text-start text-foreground"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
          >
            {initials}
          </span>
          <span className="flex min-w-0 flex-col">
            {userName ? (
              <AutoIsolate className="truncate text-[13px] leading-5 font-medium text-foreground">
                {userName}
              </AutoIsolate>
            ) : null}
            <bdi className="truncate text-[13px] leading-5 text-muted-foreground">
              {userEmail}
            </bdi>
          </span>
        </span>
      );
    }
    return (
      <>
        {notificationBell}
        <span
          role="group"
          aria-label={t("accountMenu.label", { target: auto(labelTarget) })}
          className={
            avatarOnly
              ? "inline-flex h-9 w-8 items-center justify-center rounded-full p-0 text-muted-foreground max-md:h-11 max-md:w-11"
              : "inline-flex h-9 items-center gap-1 rounded-full px-1 text-muted-foreground max-md:h-11 max-md:w-11 max-md:justify-center"
          }
        >
          <span
            aria-hidden="true"
            className="inline-flex size-7 items-center justify-center rounded-full bg-muted text-[13px] leading-5 font-medium text-foreground"
          >
            {initials}
          </span>
        </span>
      </>
    );
  }

  const menu = (
    <DropdownMenuContent
      align={variant === "drawer" ? "start" : "end"}
      className="w-64"
    >
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          {userName ? (
            <AutoIsolate className="text-foreground">{userName}</AutoIsolate>
          ) : null}
          <bdi className="truncate font-normal text-muted-foreground">
            {userEmail}
          </bdi>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        render={<Link href="/account" />}
        className="pointer-coarse:h-11"
      >
        {t("accountMenu.profile")}
      </DropdownMenuItem>
      <DropdownMenuItem
        render={<Link href="/organisations?create=1" />}
        className="pointer-coarse:h-11"
      >
        {t("accountMenu.createOrganisation")}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={signOut}
        disabled={signingOut}
        className="pointer-coarse:h-11"
      >
        {signingOut ? t("actions.signingOut") : t("actions.signOut")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  if (variant === "drawer") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          // The drawer row shows the initials, name and address, so the
          // accessible name must contain every visible part
          // (label-content-name-mismatch).
          aria-label={t("accountMenu.label", { target: drawerTarget })}
          className="flex min-h-14 w-full items-center gap-2 rounded-md p-2 text-start text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
          >
            {initials}
          </span>{" "}
          <span className="flex min-w-0 flex-col">
            {userName ? (
              <AutoIsolate className="truncate text-[13px] leading-5 font-medium text-foreground">
                {userName}
              </AutoIsolate>
            ) : null}{" "}
            <bdi className="truncate text-[13px] leading-5 text-muted-foreground">
              {userEmail}
            </bdi>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="ms-auto size-3 shrink-0 text-muted-foreground"
          />
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    );
  }

  return (
    <>
      {notificationBell}

      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("accountMenu.label", { target: auto(labelTarget) })}
          className={
            avatarOnly
              ? "inline-flex h-9 w-8 items-center justify-center rounded-full p-0 text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:h-11 max-md:w-11"
              : "inline-flex h-9 items-center gap-1 rounded-full px-1 text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:h-11 max-md:w-11 max-md:justify-center max-md:gap-0 max-md:px-0"
          }
        >
          <span
            aria-hidden="true"
            className={
              avatarOnly
                ? "inline-flex size-8 items-center justify-center rounded-full bg-muted text-[13px] leading-5 font-medium text-foreground"
                : "inline-flex size-7 items-center justify-center rounded-full bg-muted text-[13px] leading-5 font-medium text-foreground"
            }
          >
            {initials}
          </span>
          {avatarOnly ? null : (
            <ChevronDown aria-hidden="true" className="size-3 max-md:hidden" />
          )}
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    </>
  );
}
