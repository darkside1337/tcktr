"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  actorNeedsIsolation,
  auditActorLabel,
  type OrganizationAuditLogActor,
} from "@/features/audit/domain";
import {
  AUDIT_DATE_RANGES,
  AUDIT_DATE_RANGE_KEYS,
  AUDIT_EVENT_TYPE_KEYS,
  AUDIT_LOG_EVENT_TYPES,
  buildAuditLogHref,
  freshAuditLogHref,
  hasAuditLogFilters,
  parseAuditLogSearchParams,
  type AuditDateRange,
  type AuditLogEventType,
  type AuditLogFilters,
} from "@/features/audit/schemas";
import {
  ClearFiltersLink,
  FilterOption,
  FilterSelect,
  submitFilterForm,
} from "@/features/tickets/components/filter-select";
import { isolateAutoOnRtl } from "@/lib/i18n/bidi";
import { isRtlLocale } from "@/lib/i18n/locale";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";

// A form value is untrusted like any other: the same parser that reads the
// URL validates it, so a hand-crafted submission falls back to defaults.
export function readAuditLogFilterForm(data: FormData): AuditLogFilters {
  const value = (key: string) => String(data.get(key) ?? "").trim();
  return parseAuditLogSearchParams({
    type: value("type") || undefined,
    actor: value("actor") || undefined,
    range: value("range") || undefined,
  });
}

function FilterGroup<Value extends string>({
  legend,
  options,
  current,
  hrefFor,
}: {
  legend: string;
  options: { value: Value; label: string }[];
  current: string;
  hrefFor: (value: Value) => string;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 border-0 p-0">
      <legend className="mb-1 text-[13px] leading-5 font-medium text-muted-foreground">
        {legend}
      </legend>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {options.map((option) => (
          <FilterOption
            key={option.value || "all"}
            href={hrefFor(option.value)}
            label={option.label}
            active={option.value === current}
          />
        ))}
      </div>
    </fieldset>
  );
}

// One GET form: the desktop selects submit canonical hrefs, and below md the
// same filters collapse into the Filters sheet as links. The form is keyed on
// the canonical href so uncontrolled controls remount after navigation.
export function AuditLogToolbar({
  organizationSlug,
  filters,
  actors,
}: {
  organizationSlug: string;
  filters: AuditLogFilters;
  actors: readonly OrganizationAuditLogActor[];
}) {
  const t = useTranslations("Audit.toolbar");
  const tAll = useTranslations();
  const mode = useWorkspaceMode();
  const router = useRouter();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const canonicalHref = buildAuditLogHref(organizationSlug, filters, mode);
  // A filter change starts a fresh snapshot: the pinned boundary only makes
  // sense while the same result set is being paged through.
  const sheetHref = (overrides: Partial<AuditLogFilters>) =>
    freshAuditLogHref(organizationSlug, filters, overrides, mode);

  const typeChoices: { value: AuditLogEventType | ""; label: string }[] = [
    { value: "", label: t("allEventTypes") },
    ...AUDIT_LOG_EVENT_TYPES.map((eventType) => ({
      value: eventType,
      label: tAll(AUDIT_EVENT_TYPE_KEYS[eventType]),
    })),
  ];

  const rangeChoices: { value: AuditDateRange; label: string }[] =
    AUDIT_DATE_RANGES.map((range) => ({
      value: range,
      label: tAll(AUDIT_DATE_RANGE_KEYS[range]),
    }));

  const actorChoices = [
    { value: "", label: t("anyone") },
    ...actors.map((actor) => {
      const label = auditActorLabel(actor.actor, tAll);
      return {
        value: actor.userId,
        label: isolateAutoOnRtl(label, actorNeedsIsolation(actor.actor, rtl)),
      };
    }),
  ];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    submitFilterForm(
      event,
      readAuditLogFilterForm,
      (filters) => buildAuditLogHref(organizationSlug, filters, mode),
      (href) => router.push(href),
    );
  }

  return (
    <form
      key={canonicalHref}
      method="get"
      action={workspacePath(mode, organizationSlug, "/audit")}
      onSubmit={handleSubmit}
      data-audit-filters
      className="flex items-center gap-2 border-b border-border p-4 md:pt-6"
    >
      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="audit-filter-type"
          name="type"
          label={t("eventTypeLabel")}
          defaultValue={filters.type ?? ""}
          options={typeChoices}
          className="md:w-[182px]"
        />
        <FilterSelect
          id="audit-filter-actor"
          name="actor"
          label={t("actorLabel")}
          defaultValue={filters.actor ?? ""}
          options={actorChoices}
          className="md:w-[170px]"
        />
        <FilterSelect
          id="audit-filter-range"
          name="range"
          label={t("dateLabel")}
          defaultValue={filters.range}
          options={rangeChoices}
          className="md:w-[150px]"
        />
      </div>

      <div className="ms-auto flex shrink-0 items-center gap-2 md:hidden">
        <Sheet>
          <SheetTrigger className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-control bg-card px-4 text-[13px] leading-5 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11">
            <SlidersHorizontal aria-hidden="true" className="size-3.5" />
            {t("filters")}
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[80svh] gap-0"
            closeLabel={tAll("Common.actions.close")}
          >
            <SheetHeader>
              <SheetTitle>{t("filters")}</SheetTitle>
            </SheetHeader>
            <div className="mt-4 flex flex-col gap-4 overflow-y-auto">
              <FilterGroup
                legend={t("eventTypeLegend")}
                options={typeChoices}
                current={filters.type ?? ""}
                hrefFor={(value) => sheetHref({ type: value || undefined })}
              />
              <FilterGroup
                legend={t("actorLegend")}
                options={actorChoices}
                current={filters.actor ?? ""}
                hrefFor={(value) => sheetHref({ actor: value || undefined })}
              />
              <FilterGroup
                legend={t("dateLegend")}
                options={rangeChoices}
                current={filters.range}
                hrefFor={(value) => sheetHref({ range: value })}
              />
              {hasAuditLogFilters(filters) ? (
                <ClearFiltersLink
                  href={workspacePath(mode, organizationSlug, "/audit")}
                />
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </form>
  );
}
