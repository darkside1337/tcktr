"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

// The list is a section root with no current subpage: a request detail or the
// create form must not claim "My requests" is the page. The pathname alone
// decides it, so query state (?status=open, ?page=2) keeps the list current.
export function isRequestsCurrent(
  pathname: string | null,
  organizationSlug: string,
  mode: WorkspaceMode = "real",
): boolean {
  return pathname === workspacePath(mode, organizationSlug, "/tickets");
}

// A client link because the layout is shared across the customer routes and
// would not re-render on a client navigation; the hook keeps aria-current (and
// the underline that mirrors it) in step with the URL.
export function CustomerRequestsLink({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const t = useTranslations("Common.nav");
  const pathname = usePathname();
  const mode = useWorkspaceMode();
  const current = isRequestsCurrent(pathname, organizationSlug, mode);

  return (
    <Link
      href={workspacePath(mode, organizationSlug, "/tickets")}
      aria-current={current ? "page" : undefined}
      className={`hidden h-full shrink-0 items-center border-b-2 px-1 text-[13px] leading-5 font-medium hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:inline-flex ${
        current
          ? "border-foreground text-foreground"
          : "border-transparent text-muted-foreground"
      }`}
    >
      {t("myRequests")}
    </Link>
  );
}
