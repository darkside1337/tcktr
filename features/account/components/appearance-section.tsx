import type { ReactNode } from "react";
import { SettingsSection } from "../../../components/shared/settings-section";

export function AppearanceSectionView({ toggle }: { toggle: ReactNode }) {
  return (
    <SettingsSection
      title="Appearance"
      description="Remembered in this browser."
    >
      <div className="flex flex-col gap-2">
        <p
          id="account-colour-theme-label"
          className="text-[13px] leading-5 font-medium text-foreground"
        >
          Colour theme
        </p>
        {toggle}
        <p className="text-[13px] leading-5 text-muted-foreground">
          Light keeps the same layout, type and action colour. Only the
          background changes.
        </p>
      </div>
    </SettingsSection>
  );
}
