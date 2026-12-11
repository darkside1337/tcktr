"use client";

import { SlidersHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { FilterOption, FilterSelect } from "./filter-select";
import { SearchField } from "./search-field";

const FILTER_REASON = "Queue filters arrive in a later release.";
const REASON_ID = "queue-filters-reason";

const STATUS_OPTIONS = [
  "Open",
  "In progress",
  "Waiting for customer",
  "Resolved",
  "Closed",
];

const PRIORITY_OPTIONS = ["Low", "Normal", "High", "Urgent"];

const ASSIGNEE_OPTIONS = ["Anyone", "Unassigned"];

function FilterGroup({
  id,
  legend,
  options,
}: {
  id: string;
  legend: string;
  options: string[];
}) {
  const reasonId = `${id}-reason`;

  return (
    <fieldset className="flex min-w-0 flex-col gap-1 border-0 p-0">
      <legend className="mb-1 text-[13px] leading-5 font-medium text-muted-foreground">
        {legend}
      </legend>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {options.map((option, index) => (
          <FilterOption
            key={option}
            id={`${id}-${index}`}
            label={option}
            disabledReason={FILTER_REASON}
            describedBy={reasonId}
          />
        ))}
      </div>
      <span id={reasonId} className="sr-only">
        {FILTER_REASON}
      </span>
    </fieldset>
  );
}

// The toolbar is always the real one. At the phone width the three filters
// collapse into one button beside the search field; the sheet keeps the
// frame's grouped filter presentation, muted and described until the queue
// search ships.
export function QueueToolbar({ q }: { q: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-border p-4">
      <SearchField
        id="queue-search"
        defaultValue={q}
        disabledReason="Ticket search arrives in a later release."
        className="md:max-w-sm"
      />

      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="queue-filter-status"
          label="All statuses"
          disabledReason={FILTER_REASON}
        />
        <FilterSelect
          id="queue-filter-priority"
          label="All priorities"
          disabledReason={FILTER_REASON}
        />
        <FilterSelect
          id="queue-filter-assignee"
          label="Anyone"
          disabledReason={FILTER_REASON}
        />
        <p className="ml-auto text-[13px] leading-5 whitespace-nowrap text-muted-foreground">
          Sorted by last activity
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 md:hidden">
        <Sheet>
          <SheetTrigger
            aria-describedby={REASON_ID}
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
              <FilterGroup
                id="queue-sheet-status"
                legend="Status"
                options={STATUS_OPTIONS}
              />
              <FilterGroup
                id="queue-sheet-priority"
                legend="Priority"
                options={PRIORITY_OPTIONS}
              />
              <FilterGroup
                id="queue-sheet-assignee"
                legend="Assignee"
                options={ASSIGNEE_OPTIONS}
              />
            </div>
          </SheetContent>
        </Sheet>
        <span id={REASON_ID} className="sr-only">
          The filter options arrive in a later release.
        </span>
      </div>
    </div>
  );
}
