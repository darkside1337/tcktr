import { useTranslations } from "next-intl";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { SettingsSection } from "@/components/shared/settings-section";
import type { AppLocale } from "@/i18n/config";

export function LanguageSectionView({ locale }: { locale: AppLocale }) {
  const t = useTranslations("Common");

  return (
    <SettingsSection title={t("language.label")}>
      <LocaleSwitcher locale={locale} label={t("language.label")} />
    </SettingsSection>
  );
}
