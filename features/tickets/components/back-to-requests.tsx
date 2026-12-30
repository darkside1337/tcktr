import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";

// The customer's single back affordance on P-11 and P-12. One owner so the
// target, label and touch target cannot drift between the two pages.
export function BackToRequests({
  organizationSlug,
  mode = "real",
}: {
  organizationSlug: string;
  mode?: WorkspaceMode;
}) {
  const t = useTranslations("Common.nav");

  return (
    <Link
      href={workspacePath(mode, organizationSlug, "/tickets")}
      className="inline-flex h-9 w-fit items-center gap-2 rounded-full px-2 text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:h-6 [@media(pointer:coarse)]:h-11"
    >
      <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
      {t("myRequests")}
    </Link>
  );
}
