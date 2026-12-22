import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

// P-10's single back affordance. The page decides the target: the queue URL
// carried in `from` when it is a same-organisation queue path, otherwise the
// bare queue. The frame keeps it on the key line: 24px on the wide layout and
// a 44px target wherever the head shares its line with the details action.
export function BackToQueue({ href }: { href: string }) {
  const t = useTranslations("Common.nav");

  return (
    <Link
      href={href}
      className="inline-flex h-6 w-fit items-center gap-2 rounded-full px-2 text-[13px] leading-5 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-xl:h-11 [@media(pointer:coarse)]:h-11"
    >
      <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
      {t("queue")}
    </Link>
  );
}
