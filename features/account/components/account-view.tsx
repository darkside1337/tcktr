import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AuthShell } from "@/components/shared/auth-shell";
import { AccountBackLink } from "@/features/account/components/account-back-link";

export function AccountView({
  profile,
  appearance,
  language,
  organisations,
  account,
}: {
  profile: ReactNode;
  appearance: ReactNode;
  language?: ReactNode;
  organisations: ReactNode;
  account: ReactNode;
}) {
  const t = useTranslations("Account");
  const common = useTranslations("Common");

  return (
    <AuthShell width="state" skipLabel={common("skipToContent")}>
      <div
        id="auth-card"
        tabIndex={-1}
        data-account-page
        className="flex flex-col gap-6 outline-none"
      >
        <AccountBackLink />
        <div className="flex flex-col gap-2">
          <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
            {t("page.title")}
          </h1>
          <p className="text-base leading-[1.65] text-muted-foreground">
            {t("page.lead")}
          </p>
        </div>
        {profile}
        {appearance}
        {language}
        {organisations}
        {account}
      </div>
    </AuthShell>
  );
}
