import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { AuthShell } from "../components/shared/auth-shell";
import { StateSurface } from "../components/shared/state-surface";
import { buttonVariants } from "../components/ui/button";
import { getVerifiedClaims } from "../lib/auth/server";
import { resolveOrganizationForClaims } from "../lib/tenant/resolve-organization";
import { SignOutAction } from "./organisations/sign-out-action";
import { P21Title } from "./p21-title";

const P21_PATH_HEADER = "x-tcktr-pathname";

type P21Context = {
  title: string;
  exitLabel: string;
  exitHref: string;
};

// The ticket segment is the only P-21 entry that leaves the organisation
// picker for a role's own list; the exit itself is the same queue URL for both
// roles, so only its label needs the membership read.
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
  const pathname = (await headers()).get(P21_PATH_HEADER) ?? "";
  const slug = ticketSlug(pathname);

  if (slug) {
    const claims = await getVerifiedClaims();
    const resolved = claims
      ? await resolveOrganizationForClaims(claims, slug)
      : null;

    if (resolved) {
      return {
        title: "Ticket not available · Tcktr",
        exitLabel:
          resolved.membership.role === "customer"
            ? "Go to your requests"
            : "Go to the queue",
        exitHref: `/o/${resolved.organization.slug}/tickets`,
      };
    }
  }

  if (pathname.startsWith("/o/")) {
    return {
      title: "No access · Tcktr",
      exitLabel: "Go to organisations",
      exitHref: "/organisations",
    };
  }

  return {
    title: "Page not found · Tcktr",
    exitLabel: "Go to organisations",
    exitHref: "/organisations",
  };
});

export async function generateMetadata(): Promise<Metadata> {
  const { title } = await readContext();
  return { title };
}

// Root only. A nested not-found under /o/[orgSlug] would inherit the
// organisation chrome this surface must not have (PORTING §5), and one
// generic surface deliberately never confirms that a resource exists. The exit
// is chosen by context; the copy never names the resource.
export default async function NotFound() {
  const { exitHref, exitLabel } = await readContext();

  return (
    <>
      <P21Title />
      <AuthShell width="state" skipLabel="Skip to content">
        <div id="auth-card" tabIndex={-1} className="outline-none">
          <StateSurface
            size="page"
            icon="search"
            title="This page does not exist"
            explanation="The link may be out of date or mistyped. Nothing has changed in your account."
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
                <SignOutAction
                  label="Sign in with another account"
                  variant="button"
                  className="pointer-coarse:h-11"
                />
              </>
            }
          />
        </div>
      </AuthShell>
    </>
  );
}
