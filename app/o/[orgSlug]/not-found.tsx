import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { P21Title } from "@/app/p21-title";
import { SignOutAction } from "@/app/organisations/sign-out-action";
import { StateSurface } from "@/components/shared/state-surface";
import { TcktrLogo } from "@/components/shared/tcktr-logo";
import { buttonVariants } from "@/components/ui/button";
import { HideOrgChromeOnMount } from "@/features/demo/components/org-p21-chrome";
import { getVerifiedClaims } from "@/lib/auth/server";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";

const P21_PATH_HEADER = "x-tcktr-pathname";

type P21Context = {
  title: string;
  exitLabel: string;
  exitHref: string;
  authenticated: boolean;
};

function ticketSlug(pathname: string): string | null {
  const match = /^\/o\/([^/]+)\/tickets\/[^/]+\/?$/.exec(pathname);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

const readContext = cache(async (): Promise<P21Context> => {
  const t = await getTranslations("Common.notFound");
  const pathname = (await headers()).get(P21_PATH_HEADER) ?? "";
  const slug = ticketSlug(pathname);
  const claims = await getVerifiedClaims();
  const authenticated = claims !== null;

  if (slug && claims) {
    const resolved = await resolveOrganizationForClaims(claims, slug);

    if (resolved) {
      return {
        title: t("documentTitle.ticket"),
        exitLabel:
          resolved.membership.role === "customer"
            ? t("exitRequests")
            : t("exitQueue"),
        exitHref: `/o/${resolved.organization.slug}/tickets`,
        authenticated,
      };
    }
  }

  if (pathname.startsWith("/o/")) {
    return {
      title: t("documentTitle.noAccess"),
      exitLabel: t("exitOrganisations"),
      exitHref: "/organisations",
      authenticated,
    };
  }

  return {
    title: t("documentTitle.page"),
    exitLabel: t("exitOrganisations"),
    exitHref: "/organisations",
    authenticated,
  };
});

export async function generateMetadata(): Promise<Metadata> {
  const { title } = await readContext();
  return { title };
}

// Segment P-21: catches notFound() thrown by pages beneath the org layout so
// the active demo recovery shell keeps its DemoBar. It intentionally renders a
// non-main P-21 shell: the org layout owns the single <main> landmark, and
// HideOrgChromeOnMount drops the full shell chrome (path-scoped) for normal
// org P-21s while the recovery shell (without OrgChrome) keeps DemoBar.
export default async function OrgNotFound() {
  const [{ title, exitHref, exitLabel, authenticated }, t] = await Promise.all([
    readContext(),
    getTranslations("Common"),
  ]);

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
                  <>
                    <Link
                      href={exitHref}
                      className={buttonVariants({
                        className: "pointer-coarse:h-11",
                      })}
                    >
                      {exitLabel}
                    </Link>
                    {authenticated ? (
                      <SignOutAction
                        label={t("notFound.switchAccount")}
                        variant="button"
                        className="pointer-coarse:h-11"
                      />
                    ) : (
                      <Link
                        href="/login"
                        className={buttonVariants({
                          variant: "outline",
                          className: "pointer-coarse:h-11",
                        })}
                      >
                        {t("notFound.signIn")}
                      </Link>
                    )}
                  </>
                }
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
