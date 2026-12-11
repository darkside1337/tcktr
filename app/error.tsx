"use client";

import { StateSurface } from "../components/shared/state-surface";
import { Button } from "../components/ui/button";

export type AppErrorProps = {
  error: unknown;
  retry: () => void;
};

// The crash boundary, not P-22. A segment error replaces the page, so this
// surface never claims a draft, filter or scroll position survived.
export default function AppError({ retry }: AppErrorProps) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-8 text-foreground md:px-6 md:py-12">
      <StateSurface
        size="page"
        icon="alert"
        title="Something went wrong"
        explanation="The page could not be displayed. Try again to load it."
        actions={
          <Button onClick={() => retry()} className="pointer-coarse:h-11">
            Try again
          </Button>
        }
      />
    </main>
  );
}
