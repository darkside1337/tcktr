"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ChevronDown } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/auth/browser";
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
  return (
    <Link href="/organisations" className={className}>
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
}: {
  userEmail: string;
  userName?: string;
  variant?: "compact" | "drawer";
}) {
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

  const menu = (
    <DropdownMenuContent
      align={variant === "drawer" ? "start" : "end"}
      className="w-64"
    >
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          {userName ? (
            <span className="text-foreground">{userName}</span>
          ) : null}
          <span className="truncate font-normal text-muted-foreground">
            {userEmail}
          </span>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={signOut} disabled={signingOut}>
        {signingOut ? "Signing out…" : "Sign out"}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  if (variant === "drawer") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Account menu for ${initials}`}
          className="flex min-h-14 w-full items-center gap-2 rounded-md p-2 text-left text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-[13px] leading-5 font-medium text-foreground"
          >
            {initials}
          </span>
          <span className="flex min-w-0 flex-col">
            {userName ? (
              <span className="truncate text-[13px] leading-5 font-medium text-foreground">
                {userName}
              </span>
            ) : null}
            <span className="truncate text-[13px] leading-5 text-muted-foreground">
              {userEmail}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="ml-auto size-3 shrink-0 text-muted-foreground"
          />
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    );
  }

  return (
    <>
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
        {menu}
      </DropdownMenu>
    </>
  );
}
