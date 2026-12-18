import { StateSurface } from "../../../components/shared/state-surface";

// A failed snapshot names the failure and promises the data is intact. The
// retry is a plain anchor so it can never depend on the failed client tree.
export function DashboardFailure({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center">
      <StateSurface
        size="inline"
        icon="alert"
        title="Dashboard could not be loaded"
        explanation="Your counts and your work are unchanged. Nothing was lost."
        actions={
          <a
            href={`/o/${organizationSlug}`}
            className="inline-flex h-9 items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
          >
            Try again
          </a>
        }
      />
    </div>
  );
}
