"use client";

import { SlidersHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { TICKET_STATUSES } from "../schemas";
import { FilterOption, FilterSelect } from "./filter-select";
import { REQUEST_STATUS_LABELS } from "./request-status";
import { SearchField } from "./search-field";

const FILTER_REASON = "Request search and filters arrive in a later release.";
const SHEET_REASON_ID = "request-filters-reason";

const STATUS_OPTIONS = TICKET_STATUSES.map(
  (status) => REQUEST_STATUS_LABELS[status],
);

// The P-09 toolbar is the real one: search plus one status filter. Both stay
// visible and described until S-04 makes them live; at 390 they collapse into
// the same search + Filters row the staff queue uses.
export function RequestToolbar({ q }: { q: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-border p-4">
      <SearchField
        id="request-search"
        label="Search requests"
        defaultValue={q}
        disabledReason={FILTER_REASON}
        className="md:max-w-sm"
      />

      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="request-filter-status"
          label="All statuses"
          disabledReason={FILTER_REASON}
        />
        <p className="ml-auto text-[13px] leading-5 whitespace-nowrap text-muted-foreground">
          Sorted by last activity
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 md:hidden">
        <Sheet>
          <SheetTrigger
            aria-describedby={SHEET_REASON_ID}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-control bg-card px-4 text-[13px] leading-5 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
          >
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
                  {STATUS_OPTIONS.map((option, index) => (
                    <FilterOption
                      key={option}
                      id={`request-sheet-status-${index}`}
                      label={option}
                      disabledReason={FILTER_REASON}
                      describedBy={SHEET_REASON_ID}
                    />
                  ))}
                </div>
              </fieldset>
            </div>
          </SheetContent>
        </Sheet>
        <span id={SHEET_REASON_ID} className="sr-only">
          {FILTER_REASON}
        </span>
      </div>
    </div>
  );
}
