"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ChevronDown, Menu } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/auth/browser";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { TcktrLogo } from "./tcktr-logo";

type AppHeaderProps = {
  organizationName: string;
  roleLabel: string;
  userEmail: string;
  userName?: string;
  // The rail, rendered by the layout, shown inside the phone navigation sheet.
  navigation: React.ReactNode;
};

function initialsFor(name: string | undefined, email: string): string {
  const source = name?.trim() || email;
  const words = source.split(/[\s@._-]+/).filter(Boolean);
  const letters =
    words.length > 1 ? `${words[0][0]}${words[1][0]}` : source.slice(0, 2);
  return letters.toUpperCase() || "?";
}

// The reverse lockup is white and disappears on the light canvas, so light
// renders the primary (navy) treatment instead. Neither copy carries a name:
// the enclosing link is labelled.
function HeaderLockup() {
  return (
    <>
      <TcktrLogo
        arrangement="horizontal"
        treatment="reverse"
        width={70}
        decorative
        className="hidden h-[30px] w-auto dark:block"
      />
      <TcktrLogo
        arrangement="horizontal"
        treatment="primary"
        width={70}
        decorative
        className="block h-[30px] w-auto dark:hidden"
      />
    </>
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
}: AppHeaderProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const initials = initialsFor(userName, userEmail);

  async function signOut() {
    setSigningOut(true);
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="flex h-14 w-full shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4">
      <div className="flex min-w-0 items-center gap-4">
        <Sheet>
          <SheetTrigger
            aria-label="Open navigation"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:size-11 md:hidden"
          >
            <Menu aria-hidden="true" className="size-5" />
          </SheetTrigger>
          <SheetContent side="left" className="w-[280px] gap-0 p-0">
            <SheetHeader className="gap-4 border-b border-border p-4">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <Link
                href="/"
                aria-label="Tcktr home"
                className="inline-flex w-max items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <HeaderLockup />
              </Link>
              <Link
                href="/organisations"
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="truncate text-base font-semibold">
                  {organizationName}
                </span>
                <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-border px-2 text-[13px] leading-5 font-medium text-muted-foreground">
                  {roleLabel}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-3 shrink-0 text-muted-foreground"
                />
                <span className="sr-only">Switch organisation</span>
              </Link>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">{navigation}</div>
            <div className="border-t border-border p-4">
              <p className="truncate text-[13px] leading-5 text-muted-foreground">
                {userName ? `${userName} · ` : null}
                {userEmail}
              </p>
              <button
                type="button"
                onClick={signOut}
                disabled={signingOut}
                className="mt-2 inline-flex min-h-11 items-center text-[13px] leading-5 font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:text-disabled"
              >
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </SheetContent>
        </Sheet>

        <Link
          href="/"
          aria-label="Tcktr home"
          className="hidden shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:inline-flex"
        >
          <HeaderLockup />
        </Link>
        <span
          aria-hidden="true"
          className="hidden h-5 w-px shrink-0 bg-border md:block"
        />

        <Link
          href="/organisations"
          className="flex min-w-0 items-center gap-2 rounded-full px-2 py-1 text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="truncate text-base font-semibold">
            {organizationName}
          </span>
          <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-border px-2 text-[13px] leading-5 font-medium text-muted-foreground">
            {roleLabel}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-3 shrink-0 text-muted-foreground"
          />
          <span className="sr-only">Switch organisation</span>
        </Link>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label="Notifications"
          aria-disabled="true"
          aria-describedby="notifications-reason"
          className="inline-flex size-9 cursor-not-allowed items-center justify-center rounded-full text-disabled max-md:size-11"
        >
          <Bell aria-hidden="true" className="size-5" />
        </button>
        <span id="notifications-reason" className="sr-only">
          Notifications arrive in a later release.
        </span>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Account menu for ${initials}`}
            className="inline-flex h-9 items-center gap-1 rounded-full px-1 text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:h-11"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-7 items-center justify-center rounded-full bg-muted text-[13px] leading-5 font-medium text-foreground"
            >
              {initials}
            </span>
            <ChevronDown aria-hidden="true" className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              {userName ? (
                <span className="text-foreground">{userName}</span>
              ) : null}
              <span className="truncate font-normal text-muted-foreground">
                {userEmail}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={signOut} disabled={signingOut}>
              {signingOut ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
