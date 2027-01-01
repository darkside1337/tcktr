import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import {
  generateP21Metadata,
  P21NotFoundActions,
  readP21Context,
} from "@/components/shared/p21-context";
import { P21Title } from "@/components/shared/p21-title";
import { StateSurface } from "@/components/shared/state-surface";
import { TcktrLogo } from "@/components/shared/tcktr-logo";
import { HideOrgChromeOnMount } from "@/features/demo/components/org-p21-chrome";

export async function generateOrgNotFoundMetadata(): Promise<Metadata> {
  return generateP21Metadata();
}

// Segment P-21: catches notFound() thrown by pages beneath the org layout so
// the active demo recovery shell keeps its DemoBar. It intentionally renders a
// non-main P-21 shell: the org layout owns the single <main> landmark, and
// HideOrgChromeOnMount drops the full shell chrome (path-scoped) for normal
// org P-21s while the recovery shell (without OrgChrome) keeps DemoBar.
export async function OrgNotFoundSurface() {
  const [{ title, exitHref, exitLabel, authenticated, mode }, t] =
    await Promise.all([readP21Context(), getTranslations("Common")]);

  return (
    <>
      <P21Title title={title} />
      <HideOrgChromeOnMount />
      <div
        data-org-p21=""
        className="relative flex min-h-svh w-full flex-col bg-background px-4 py-8 text-foreground md:px-6 md:py-12"
      >
        <a
          href="#auth-card"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
        >
          {t("skipToContent")}
        </a>
        <div className="m-auto flex w-full max-w-[560px] flex-col gap-6">
          <span
            dir="ltr"
            className="inline-flex min-h-11 items-center justify-center self-center p-2"
          >
            <TcktrLogo
              arrangement="horizontal"
              treatment="reverse"
              width={51}
              decorative
              className="hidden h-[22px] w-auto dark:block"
            />
            <TcktrLogo
              arrangement="horizontal"
              treatment="primary"
              width={51}
              decorative
              className="block h-[22px] w-auto dark:hidden"
            />
          </span>
          <div className="flex flex-col">
            <div id="auth-card" tabIndex={-1} className="outline-none">
              <StateSurface
                size="page"
                icon="search"
                title={t("notFound.title")}
                explanation={t("notFound.body")}
                className="md:px-8"
                actions={
                  <P21NotFoundActions
                    exitHref={exitHref}
                    exitLabel={exitLabel}
                    authenticated={authenticated}
                    switchAccountLabel={t("notFound.switchAccount")}
                    signInLabel={t("notFound.signIn")}
                    mode={mode}
                  />
                }
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
