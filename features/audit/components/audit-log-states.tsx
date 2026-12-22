import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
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
import {
  describeAuditLogEmptyReason,
  type AuditActor,
} from "@/features/audit/domain";
import type { AuditLogFilters } from "@/features/audit/schemas";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { directionForIntlLocale } from "@/lib/i18n/locale";

const SKELETON_ROWS = 8;

// One polite announcement inside the busy boundary. The page header, filters
// and the shell around the record stay rendered while this replaces only the
// rows.
export function AuditLogLoading() {
  const t = useTranslations("Audit");
  return (
    <div
      data-audit-loading
      aria-busy="true"
      className="flex min-h-0 flex-1 flex-col"
    >
      <p role="status" aria-live="polite" className="sr-only">
        {t("loading")}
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
  const t = useTranslations("Audit.failure");
  const actions = useTranslations("Common.actions");
  return (
    <div className="flex min-h-[336px] flex-1 items-center justify-center p-4">
      <StateSurface
        size="inline"
        icon="alert"
        title={t("title")}
        explanation={t("explanation")}
        actions={
          <Link href={retryHref} className={buttonVariants()}>
            {actions("tryAgain")}
          </Link>
        }
      />
    </div>
  );
}

export function AuditLogEmpty() {
  const t = useTranslations("Audit.empty");
  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyTitle className="text-[22px] leading-[30px]">
          {t("title")}
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          {t("description")}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function AuditLogFilteredEmpty({
  filters,
  actor,
  clearHref,
}: {
  filters: AuditLogFilters;
  actor: AuditActor | undefined;
  clearHref: string;
}) {
  const t = useTranslations();
  const translate: MessageTranslator = (key, values) => t(key, values);
  const locale = useLocale();
  const rtl = directionForIntlLocale(locale) === "rtl";
  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyTitle className="text-[22px] leading-[30px]">
          {t("Audit.filteredEmpty.title")}
        </EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          {describeAuditLogEmptyReason(filters, actor, translate, rtl)}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-md">
        <Link
          href={clearHref}
          prefetch={false}
          className="inline-flex h-9 items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        >
          {t("Common.filters.clear")}
        </Link>
      </EmptyContent>
    </Empty>
  );
}
