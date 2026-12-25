import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

// P-19's single back affordance. The account page is standalone (no
// organisation chrome), so it defaults to the organisation picker every
// signed-in person lands on; tenant chrome can pass its own href.
export function AccountBackLink({
  href = "/organisations",
}: {
  href?: string;
} = {}) {
  const t = useTranslations("Account");

  return (
    <Link
      href={href}
      className="inline-flex h-9 w-fit items-center gap-2 rounded-full px-2 text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:h-6 [@media(pointer:coarse)]:h-11"
    >
      <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
      {t("page.back")}
    </Link>
  );
}
