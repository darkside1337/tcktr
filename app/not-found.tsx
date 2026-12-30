import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/shared/auth-shell";
import {
  generateP21Metadata,
  P21NotFoundActions,
  readP21Context,
} from "@/components/shared/p21-context";
import { P21Title } from "@/components/shared/p21-title";
import { StateSurface } from "@/components/shared/state-surface";

export async function generateMetadata(): Promise<Metadata> {
  return generateP21Metadata();
}

// Root boundary: the bare P-21 surface without organisation chrome. The segment
// boundary under /o/[orgSlug] shares this context and action surface for
// notFound() thrown inside the org layout while retaining its recovery shell.
// One generic surface deliberately never confirms that a resource exists; the
// exit is chosen by context and the copy never names the resource.
export default async function NotFound() {
  const [{ title, exitHref, exitLabel, authenticated, mode }, t] =
    await Promise.all([readP21Context(), getTranslations("Common")]);

  return (
    <>
      <P21Title title={title} />
      <AuthShell width="state" skipLabel={t("skipToContent")}>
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
      </AuthShell>
    </>
  );
}
