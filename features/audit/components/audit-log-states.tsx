import Link from "next/link";
import { StateSurface } from "@/components/shared/state-surface";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { describeAuditLogEmptyReason } from "@/features/audit/domain";
import type { AuditLogFilters } from "@/features/audit/schemas";

const SKELETON_ROWS = 8;

// One polite announcement inside the busy boundary. The page header, filters
// and the shell around the record stay rendered while this replaces only the
// rows.
export function AuditLogLoading() {
  return (
    <div
      data-audit-loading
      aria-busy="true"
      className="flex min-h-0 flex-1 flex-col"
    >
      <p role="status" aria-live="polite" className="sr-only">
        Loading events
      </p>
      <div aria-hidden="true" className="flex flex-col gap-2 p-4 md:p-6">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <div
            key={index}
            className="flex h-[76px] flex-col justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 min-[900px]:h-16 min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:border-t-0 min-[900px]:border-b min-[900px]:py-0 min-[900px]:last:border-b-0"
          >
            <Skeleton className="h-3 w-48 max-w-full" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AuditLogFailure({ retryHref }: { retryHref: string }) {
  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
      <StateSurface
        size="inline"
        icon="alert"
        title="Audit log could not be loaded"
        explanation="Nothing has changed. Your filters are still applied."
        actions={
          <Link href={retryHref} className={buttonVariants()}>
            Try again
          </Link>
        }
      />
    </div>
  );
}

export function AuditLogEmpty() {
  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyTitle className="text-[22px] leading-[30px]">
          No organisation events yet
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          Membership changes and invitations appear here as they happen.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function AuditLogFilteredEmpty({
  filters,
  actorName,
  clearHref,
}: {
  filters: AuditLogFilters;
  actorName: string | undefined;
  clearHref: string;
}) {
  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyTitle className="text-[22px] leading-[30px]">
          No events match
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          {describeAuditLogEmptyReason(filters, actorName)}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-md">
        <Link
          href={clearHref}
          prefetch={false}
          className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        >
          Clear filters
        </Link>
      </EmptyContent>
    </Empty>
  );
}
