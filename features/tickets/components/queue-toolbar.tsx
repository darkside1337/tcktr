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
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type QueueFilters,
  type TicketPriority,
  type TicketStatus,
} from "../schemas";
import { FilterOption, FilterSelect } from "./filter-select";
import { QUEUE_PRIORITY, QUEUE_STATUS } from "./queue-labels";
import { SearchField } from "./search-field";

type QueueToolbarProps = {
  organizationSlug: string;
  filters: QueueFilters;
  assignees: { userId: string; displayName: string }[];
};

type StaffAssignee = QueueToolbarProps["assignees"][number];

const STATUS_CHOICES: { value: TicketStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  ...TICKET_STATUSES.map((status) => ({
    value: status,
    label: QUEUE_STATUS[status].label,
  })),
];

const PRIORITY_CHOICES: { value: TicketPriority | ""; label: string }[] = [
  { value: "", label: "All priorities" },
  ...TICKET_PRIORITIES.map((priority) => ({
    value: priority,
    label: QUEUE_PRIORITY[priority].label,
  })),
];

function assigneeChoices(
  assignees: StaffAssignee[],
): { value: string; label: string }[] {
  return [
    { value: "", label: "Anyone" },
    { value: "unassigned", label: "Unassigned" },
    ...assignees.map((assignee) => ({
      value: assignee.userId,
      label: assignee.displayName,
    })),
  ];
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

// The toolbar is one GET form. The native submission is intercepted so that
// empty controls never enter the URL: only the canonical filter set is
// navigated to. At the phone width the three filters collapse into the sheet,
// whose options are links that apply one filter each.
export function QueueToolbar({
  organizationSlug,
  filters,
  assignees,
}: QueueToolbarProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const status = value("status");
    const priority = value("priority");
    const assignee = value("assignee");

    window.location.assign(
      buildQueueHref(organizationSlug, {
        q: value("q"),
        status: status ? (status as TicketStatus) : undefined,
        priority: priority ? (priority as TicketPriority) : undefined,
        assignee: assignee || undefined,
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
        id="queue-search"
        defaultValue={filters.q}
        className="md:max-w-sm"
      />

      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="queue-filter-status"
          name="status"
          label="Filter by status"
          defaultValue={filters.status ?? ""}
          options={STATUS_CHOICES}
        />
        <FilterSelect
          id="queue-filter-priority"
          name="priority"
          label="Filter by priority"
          defaultValue={filters.priority ?? ""}
          options={PRIORITY_CHOICES}
        />
        <FilterSelect
          id="queue-filter-assignee"
          name="assignee"
          label="Filter by assignee"
          defaultValue={filters.assignee ?? ""}
          options={assigneeChoices(assignees)}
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
              <FilterGroup
                legend="Status"
                options={STATUS_CHOICES}
                current={filters.status ?? ""}
                hrefFor={(value) =>
                  buildQueueHref(organizationSlug, {
                    ...filters,
                    status: value || undefined,
                    page: 1,
                  })
                }
              />
              <FilterGroup
                legend="Priority"
                options={PRIORITY_CHOICES}
                current={filters.priority ?? ""}
                hrefFor={(value) =>
                  buildQueueHref(organizationSlug, {
                    ...filters,
                    priority: value || undefined,
                    page: 1,
                  })
                }
              />
              <FilterGroup
                legend="Assignee"
                options={assigneeChoices(assignees)}
                current={filters.assignee ?? ""}
                hrefFor={(value) =>
                  buildQueueHref(organizationSlug, {
                    ...filters,
                    assignee: value || undefined,
                    page: 1,
                  })
                }
              />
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
