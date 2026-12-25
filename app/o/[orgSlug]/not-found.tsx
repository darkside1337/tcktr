import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { P21Title } from "@/app/p21-title";
import { SignOutAction } from "@/app/organisations/sign-out-action";
import { AuthShell } from "@/components/shared/auth-shell";
import { StateSurface } from "@/components/shared/state-surface";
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
// the active demo recovery shell keeps its DemoBar. Normal full shells drop
// their chrome through HideOrgChromeOnMount; the recovery shell does not use
// OrgChrome, so the sandbox ribbon remains alongside this surface.
export default async function OrgNotFound() {
  const [{ title, exitHref, exitLabel, authenticated }, t] = await Promise.all([
    readContext(),
    getTranslations("Common"),
  ]);

  return (
    <>
      <P21Title title={title} />
      <HideOrgChromeOnMount />
      <AuthShell width="state" skipLabel={t("skipToContent")}>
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
      </AuthShell>
    </>
  );
}
