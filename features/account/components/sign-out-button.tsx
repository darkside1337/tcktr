"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/lib/auth/use-sign-out";

export function SignOutButton() {
  const { pending, signOut } = useSignOut();
  const t = useTranslations("Common");

  return (
    <Button
      type="button"
      variant="outline"
      onClick={signOut}
      disabled={pending}
      className="pointer-coarse:h-11"
    >
      {pending ? t("actions.signingOut") : t("actions.signOut")}
    </Button>
  );
}
