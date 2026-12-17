import type { ReactNode } from "react";
import { AuthShell } from "../../../components/shared/auth-shell";

export function AccountView({
  profile,
  appearance,
  organisations,
  account,
}: {
  profile: ReactNode;
  appearance: ReactNode;
  organisations: ReactNode;
  account: ReactNode;
}) {
  return (
    <AuthShell width="state" skipLabel="Skip to content">
      <div
        id="auth-card"
        tabIndex={-1}
        data-account-page
        className="flex flex-col gap-6 outline-none"
      >
        <div className="flex flex-col gap-2">
          <h1 className="text-[22px] leading-[30px] font-semibold text-foreground">
            Profile and account
          </h1>
          <p className="text-base leading-[1.65] text-muted-foreground">
            Your profile and the organisations you belong to.
          </p>
        </div>
        {profile}
        {appearance}
        {organisations}
        {account}
      </div>
    </AuthShell>
  );
}
