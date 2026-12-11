import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "../components/shared/auth-shell";
import { StateSurface } from "../components/shared/state-surface";
import { buttonVariants } from "../components/ui/button";

export const metadata: Metadata = {
  title: "Page not found · Tcktr",
};

// Root only. A nested not-found under /o/[orgSlug] would inherit the
// organisation chrome this surface must not have (PORTING §5), and one
// generic surface deliberately never confirms that a resource exists.
export default function NotFound() {
  return (
    <AuthShell width="state" skipLabel="Skip to content">
      <div id="auth-card" tabIndex={-1} className="outline-none">
        <StateSurface
          size="page"
          icon="search"
          title="This page does not exist"
          explanation="The link may be out of date or mistyped. Nothing has changed in your account."
          className="md:px-8"
          actions={
            <Link
              href="/organisations"
              className={buttonVariants({
                className: "pointer-coarse:h-11",
              })}
            >
              Go to organisations
            </Link>
          }
        />
      </div>
    </AuthShell>
  );
}
