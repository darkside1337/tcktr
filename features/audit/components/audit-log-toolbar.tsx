"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { OrganizationAuditLogActor } from "@/features/audit/domain";
import {
  AUDIT_DATE_RANGES,
  AUDIT_DATE_RANGE_LABELS,
  AUDIT_EVENT_TYPE_LABELS,
  AUDIT_LOG_EVENT_TYPES,
  buildAuditLogHref,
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
} from "@/features/tickets/components/filter-select";

const TYPE_CHOICES: { value: AuditLogEventType | ""; label: string }[] = [
  { value: "", label: "All event types" },
  ...AUDIT_LOG_EVENT_TYPES.map((eventType) => ({
    value: eventType,
    label: AUDIT_EVENT_TYPE_LABELS[eventType],
  })),
];

const RANGE_CHOICES: { value: AuditDateRange; label: string }[] =
  AUDIT_DATE_RANGES.map((range) => ({
    value: range,
    label: AUDIT_DATE_RANGE_LABELS[range],
  }));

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
  const router = useRouter();
  const canonicalHref = buildAuditLogHref(organizationSlug, filters);
  // A filter change starts a fresh snapshot: the pinned boundary only makes
  // sense while the same result set is being paged through.
  const sheetHref = (overrides: Partial<AuditLogFilters>) =>
    buildAuditLogHref(organizationSlug, {
      ...filters,
      asOf: undefined,
      ...overrides,
      page: 1,
    });

  const actorChoices = [
    { value: "", label: "Anyone" },
    ...actors.map((actor) => ({
      value: actor.userId,
      label: actor.displayName,
    })),
  ];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(
      buildAuditLogHref(
        organizationSlug,
        readAuditLogFilterForm(new FormData(event.currentTarget)),
      ),
    );
  }

  return (
    <form
      key={canonicalHref}
      method="get"
      action={`/o/${organizationSlug}/audit`}
      onSubmit={handleSubmit}
      data-audit-filters
      className="flex items-center gap-2 border-b border-border p-4 md:pt-6"
    >
      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="audit-filter-type"
          name="type"
          label="Filter by event type"
          defaultValue={filters.type ?? ""}
          options={TYPE_CHOICES}
          className="md:w-[182px]"
        />
        <FilterSelect
          id="audit-filter-actor"
          name="actor"
          label="Filter by actor"
          defaultValue={filters.actor ?? ""}
          options={actorChoices}
          className="md:w-[170px]"
        />
        <FilterSelect
          id="audit-filter-range"
          name="range"
          label="Filter by date"
          defaultValue={filters.range}
          options={RANGE_CHOICES}
          className="md:w-[150px]"
        />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2 md:hidden">
        <Sheet>
          <SheetTrigger className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-control bg-card px-4 text-[13px] leading-5 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11">
            <SlidersHorizontal aria-hidden="true" className="size-3.5" />
            Filters
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[80svh] gap-0">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
            </SheetHeader>
            <div className="mt-4 flex flex-col gap-4 overflow-y-auto">
              <FilterGroup
                legend="Event type"
                options={TYPE_CHOICES}
                current={filters.type ?? ""}
                hrefFor={(value) => sheetHref({ type: value || undefined })}
              />
              <FilterGroup
                legend="Actor"
                options={actorChoices}
                current={filters.actor ?? ""}
                hrefFor={(value) => sheetHref({ actor: value || undefined })}
              />
              <FilterGroup
                legend="Date"
                options={RANGE_CHOICES}
                current={filters.range}
                hrefFor={(value) => sheetHref({ range: value })}
              />
              {hasAuditLogFilters(filters) ? (
                <ClearFiltersLink href={`/o/${organizationSlug}/audit`} />
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </form>
  );
}
