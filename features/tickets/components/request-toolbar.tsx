"use client";

import type { FormEvent } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../../../components/ui/sheet";
import {
  buildQueueHref,
  hasActiveFilters,
  TICKET_STATUSES,
  type RequestFilters,
  type TicketStatus,
} from "../schemas";
import { FilterOption, FilterSelect } from "./filter-select";
import { REQUEST_STATUS_LABELS } from "./request-status";
import { SearchField } from "./search-field";

type RequestToolbarProps = {
  organizationSlug: string;
  filters: RequestFilters;
};

const STATUS_CHOICES: { value: TicketStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  ...TICKET_STATUSES.map((status) => ({
    value: status,
    label: REQUEST_STATUS_LABELS[status],
  })),
];

// The P-09 toolbar is one GET form: search plus one status filter. At 390 they
// collapse into the same search + Filters row the staff queue uses, and the
// sheet lists the status choices as links.
export function RequestToolbar({
  organizationSlug,
  filters,
}: RequestToolbarProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);
    const status = String(data.get("status") ?? "").trim();

    window.location.assign(
      buildQueueHref(organizationSlug, {
        q: String(data.get("q") ?? "").trim(),
        status: status ? (status as TicketStatus) : undefined,
        page: 1,
      }),
    );
  }

  return (
    <form
      method="get"
      action={`/o/${organizationSlug}/tickets`}
      onSubmit={handleSubmit}
      className="flex items-center gap-3 border-b border-border p-4"
    >
      <SearchField
        id="request-search"
        label="Search requests"
        defaultValue={filters.q}
        className="md:max-w-sm"
      />

      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="request-filter-status"
          name="status"
          label="Filter by status"
          defaultValue={filters.status ?? ""}
          options={STATUS_CHOICES}
        />
        <p className="ml-auto text-[13px] leading-5 whitespace-nowrap text-muted-foreground">
          Sorted by last activity
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 md:hidden">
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
              <fieldset className="flex min-w-0 flex-col gap-1 border-0 p-0">
                <legend className="mb-1 text-[13px] leading-5 font-medium text-muted-foreground">
                  Status
                </legend>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                  {STATUS_CHOICES.map((option) => (
                    <FilterOption
                      key={option.value || "all"}
                      href={buildQueueHref(organizationSlug, {
                        ...filters,
                        status: option.value || undefined,
                        page: 1,
                      })}
                      label={option.label}
                      active={option.value === (filters.status ?? "")}
                    />
                  ))}
                </div>
              </fieldset>
              {hasActiveFilters(filters) ? (
                <a
                  href={`/o/${organizationSlug}/tickets`}
                  className="inline-flex h-11 items-center justify-center rounded-md border border-control px-2 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Clear filters
                </a>
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </form>
  );
}
