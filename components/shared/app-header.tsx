"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { HeaderActions, OrganisationSwitchLink } from "./header-actions";
import { workspaceHomeHref } from "@/lib/routing/workspace-mode";
import { HeaderLockup } from "./header-lockup";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";

type AppHeaderProps = {
  organizationName: string;
  roleLabel: string;
  userEmail: string;
  userName?: string;
  // The rail, rendered by the layout, shown inside the phone navigation sheet.
  navigation: React.ReactNode;
  // S-09's live bell, composed by the layout that read the unread count.
  notificationBell?: React.ReactNode;
};

function MobileNavigationSheet({
  organizationName,
  roleLabel,
  navigation,
}: Pick<AppHeaderProps, "organizationName" | "roleLabel" | "navigation">) {
  const t = useTranslations("Common");
  const mode = useWorkspaceMode();
  const homeHref = workspaceHomeHref(mode);
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t("header.openNavigation")}
        className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-foreground after:absolute after:-inset-1 after:rounded-full after:content-[''] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:hidden"
      >
        <Menu aria-hidden="true" className="size-5" />
      </SheetTrigger>
      <SheetContent
        side="inline-start"
        closeLabel={t("actions.close")}
        onClick={(event) => {
          // Same-route links do not remount this keyed sheet, so close on the
          // anchor itself as well as on pathname changes.
          if (event.target instanceof Element && event.target.closest("a")) {
            setOpen(false);
          }
        }}
        className="w-[300px] gap-0 rounded-none border-y-0 border-s border-e-0 border-border p-0 data-[side=inline-start]:w-[300px]"
      >
        <SheetHeader className="gap-6 border-b border-border px-4 pt-6 pb-6">
          <SheetTitle className="sr-only">{t("header.navigation")}</SheetTitle>
          <Link
            href={homeHref}
            aria-label={t("header.home")}
            dir="ltr"
            className="inline-flex w-max items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <HeaderLockup width={84} />
          </Link>
          <OrganisationSwitchLink
            organizationName={organizationName}
            roleLabel={roleLabel}
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">{navigation}</div>
      </SheetContent>
    </Sheet>
  );
}

// Staff chrome. It owns only menu and sheet state; the organisation, role and
// identity are presentation inputs from the layout.
export function AppHeader({
  organizationName,
  roleLabel,
  userEmail,
  userName,
  navigation,
  notificationBell,
}: AppHeaderProps) {
  const t = useTranslations("Common");
  const pathname = usePathname();
  const mode = useWorkspaceMode();
  const homeHref = workspaceHomeHref(mode);

  return (
    <header className="flex h-14 w-full shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 max-md:gap-1.5">
      <div className="flex min-w-0 items-center gap-4 max-md:gap-1.5">
        <MobileNavigationSheet
          key={pathname}
          organizationName={organizationName}
          roleLabel={roleLabel}
          navigation={navigation}
        />

        <Link
          href={homeHref}
          aria-label={t("header.home")}
          dir="ltr"
          className="hidden shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:inline-flex"
        >
          <HeaderLockup width={84} />
        </Link>
        <span
          aria-hidden="true"
          className="hidden h-5 w-px shrink-0 bg-border md:block"
        />

        <OrganisationSwitchLink
          organizationName={organizationName}
          roleLabel={roleLabel}
          className="flex h-9 min-w-0 items-center gap-2 rounded-full px-2 text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:h-11 max-md:px-1 pointer-coarse:h-11"
        />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <HeaderActions
          userEmail={userEmail}
          userName={userName}
          notificationBell={notificationBell}
        />
      </div>
    </header>
  );
}
