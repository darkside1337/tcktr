"use client";

import { useTranslations } from "next-intl";
import { QuietAction } from "@/components/shared/quiet-action";
import { useSignOut } from "@/lib/auth/use-sign-out";

type SwitchAccountActionProps = {
  label?: string;
};

// Signs the current account out before reaching /login. The proxy's short-lived
// invite-return cookie carries the invitation through the next sign-in, so the
// token never enters `next` or the OAuth redirectTo.
export function SwitchAccountAction({ label }: SwitchAccountActionProps) {
  const t = useTranslations("Auth.switchAccount");
  const { pending, signOut } = useSignOut();

  return (
    <QuietAction onClick={signOut} disabled={pending}>
      {pending ? t("pending") : (label ?? t("label"))}
    </QuietAction>
  );
}
