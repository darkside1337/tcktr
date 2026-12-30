import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { getVerifiedClaims } from "@/lib/auth/server";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { getDemoRequestContext } from "@/features/demo/server/guard";
import {
  workspaceModeFromPathname,
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import { SignOutAction } from "./sign-out-action";

const P21_PATH_HEADER = "x-tcktr-pathname";

export type P21Context = {
  title: string;
  exitLabel: string;
  exitHref: string;
  authenticated: boolean;
  mode: WorkspaceMode;
};

// The ticket segment is the only P-21 entry that leaves the organisation
// picker for a role's own list; the exit itself is the same queue URL for both
// roles, so only its label needs the membership read.
function ticketSlug(pathname: string): string | null {
  const match = /^(?:\/demo)?\/o\/([^/]+)\/tickets\/[^/]+\/?$/.exec(pathname);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export const readP21Context = cache(async (): Promise<P21Context> => {
  const t = await getTranslations("Common.notFound");
  const pathname = (await headers()).get(P21_PATH_HEADER) ?? "";
  const mode = workspaceModeFromPathname(pathname);
  const slug = ticketSlug(pathname);

  if (mode === "demo") {
    const demo = await getDemoRequestContext();
    if (demo.status === "active" && demo.claims) {
      const resolved = await resolveOrganizationForClaims(
        demo.claims,
        slug ?? demo.assignment.organizationSlug,
      );
      if (slug && resolved) {
        return {
          title: t("documentTitle.ticket"),
          exitLabel:
            resolved.membership.role === "customer"
              ? t("exitRequests")
              : t("exitQueue"),
          exitHref: workspacePath(
            "demo",
            resolved.organization.slug,
            "/tickets",
          ),
          authenticated: true,
          mode,
        };
      }
      return {
        title: pathname.startsWith("/demo/o/")
          ? t("documentTitle.noAccess")
          : t("documentTitle.page"),
        exitLabel: t("exitOrganisations"),
        exitHref: "/demo",
        authenticated: true,
        mode,
      };
    }
    return {
      title: pathname.startsWith("/demo/o/")
        ? t("documentTitle.noAccess")
        : t("documentTitle.page"),
      exitLabel: t("exitOrganisations"),
      exitHref: "/demo",
      authenticated: false,
      mode,
    };
  }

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
        mode,
      };
    }
  }

  return {
    title: pathname.startsWith("/o/")
      ? t("documentTitle.noAccess")
      : t("documentTitle.page"),
    exitLabel: t("exitOrganisations"),
    exitHref: "/organisations",
    authenticated,
    mode,
  };
});

export async function generateP21Metadata(): Promise<Metadata> {
  const { title } = await readP21Context();
  return { title };
}

type P21NotFoundActionsProps = Pick<
  P21Context,
  "exitHref" | "exitLabel" | "authenticated"
> & {
  switchAccountLabel: string;
  signInLabel: string;
  mode?: WorkspaceMode;
};

export function P21NotFoundActions({
  exitHref,
  exitLabel,
  authenticated,
  switchAccountLabel,
  signInLabel,
  mode = "real",
}: P21NotFoundActionsProps) {
  return (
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
        mode === "demo" ? (
          <Link
            href="/demo"
            className={buttonVariants({
              variant: "default",
              className: "pointer-coarse:h-11",
            })}
          >
            {switchAccountLabel}
          </Link>
        ) : (
          <SignOutAction
            label={switchAccountLabel}
            variant="button"
            className="pointer-coarse:h-11"
          />
        )
      ) : (
        <Link
          href={mode === "demo" ? "/demo" : "/login"}
          className={buttonVariants({
            variant: "outline",
            className: "pointer-coarse:h-11",
          })}
        >
          {signInLabel}
        </Link>
      )}
    </>
  );
}
