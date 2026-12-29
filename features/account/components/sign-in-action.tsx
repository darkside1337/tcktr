import { useTranslations } from "next-intl";
import { sessionExpiredLoginHref } from "@/lib/auth/session-expired-login";

export function SignInAction({ next }: { next: string }) {
  const common = useTranslations("Common");
  const label = common("actions.signIn");

  return (
    <a
      href={sessionExpiredLoginHref(next)}
      className="inline-flex h-8 items-center rounded-full border border-input px-3 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:h-11"
    >
      {label}
    </a>
  );
}
