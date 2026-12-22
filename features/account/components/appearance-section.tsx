import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { SettingsSection } from "@/components/shared/settings-section";

export function AppearanceSectionView({ toggle }: { toggle: ReactNode }) {
  const t = useTranslations("Account");

  return (
    <SettingsSection
      title={t("appearance.title")}
      description={t("appearance.description")}
    >
      <div className="flex flex-col gap-2">
        <p
          id="account-colour-theme-label"
          className="text-[13px] leading-5 font-medium text-foreground"
        >
          {t("appearance.colourTheme")}
        </p>
        {toggle}
        <p className="text-[13px] leading-5 text-muted-foreground">
          {t("appearance.themeHelp")}
        </p>
      </div>
    </SettingsSection>
  );
}
