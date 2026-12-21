"use client";

import { useTranslations } from "next-intl";
import { StateSurface } from "@/components/shared/state-surface";
import { Button } from "@/components/ui/button";

export type AppErrorProps = {
  error: unknown;
  retry: () => void;
};

// The crash boundary, not P-22. A segment error replaces the page, so this
// surface never claims a draft, filter or scroll position survived.
export default function AppError({ retry }: AppErrorProps) {
  return <AppErrorSurface onClick={() => retry()} />;
}

// Kept separate so the boundary itself stays a pure function: the copy and the
// retry control need the request's translator, the boundary only forwards.
function AppErrorSurface({ onClick }: { onClick: () => void }) {
  const t = useTranslations("Common.error");

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-8 text-foreground md:px-6 md:py-12">
      <StateSurface
        size="page"
        icon="alert"
        title={t("title")}
        explanation={t("body")}
        actions={
          <Button onClick={onClick} className="pointer-coarse:h-11">
            {t("retry")}
          </Button>
        }
      />
    </main>
  );
}
