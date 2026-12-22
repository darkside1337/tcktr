import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { ACCOUNT_DELETED_LOGIN_REASON } from "@/features/account/domain";
import {
  LoginView,
  parseLoginReason,
  resolveNextPath,
} from "@/features/auth/components/login-view";
import { isLanguageSwitcherVisible } from "@/i18n/server-config";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import { getAppLocale } from "@/lib/i18n/request-locale";

export const dynamic = "force-dynamic";

type LoginPageProps = {
  searchParams: Promise<{
    reason?: string | string[];
    next?: string | string[];
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const reason = parseLoginReason(params.reason);

  // getClaims verifies a JWT locally, so it can outlive the Auth user (a
  // deleted account or an Auth outage). Redirect only when getUser also
  // confirms the identity, or /organisations would send it straight back.
  const claims = await getVerifiedClaims();
  if (claims && reason !== ACCOUNT_DELETED_LOGIN_REASON) {
    const user = await getVerifiedUser();
    if (user) {
      redirect("/organisations");
    }
  }

  let languageSwitcher: ReactNode;
  if (isLanguageSwitcherVisible()) {
    const locale = await getAppLocale();
    const t = await getTranslations("Common");
    languageSwitcher = (
      <LocaleSwitcher locale={locale} label={t("language.label")} />
    );
  }

  return (
    <LoginView
      reason={reason}
      next={resolveNextPath(params.next)}
      languageSwitcher={languageSwitcher}
    />
  );
}
