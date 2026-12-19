"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  buildQueueHref,
  TICKET_STATUSES,
  type RequestFilters,
  type TicketStatus,
} from "@/features/tickets/schemas";
import {
  FilterSelect,
  readRequestFilterForm,
  submitFilters,
} from "./filter-select";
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

// The P-09 toolbar is one GET form: search plus one status filter. At 390 the
// search takes the full width and the status control sits beneath it, matching
// the frame; the filter stays the native select and the URL state is unchanged.
export function RequestToolbar({
  organizationSlug,
  filters,
}: RequestToolbarProps) {
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    submitFilters(event, organizationSlug, readRequestFilterForm, (href) =>
      router.push(href),
    );
  }

  return (
    <form
      // The controls are uncontrolled, so a client navigation to another
      // filter set must remount them; otherwise they keep stale DOM values.
      key={buildQueueHref(organizationSlug, filters)}
      method="get"
      action={`/o/${organizationSlug}/tickets`}
      onSubmit={handleSubmit}
      className="flex flex-col items-stretch gap-2 border-b border-border p-4 md:flex-row md:items-center md:pt-6"
    >
      <SearchField
        id="request-search"
        label="Search requests"
        defaultValue={filters.q}
        className="w-full md:w-80 md:flex-none"
      />

      <FilterSelect
        id="request-filter-status"
        name="status"
        label="Filter by status"
        defaultValue={filters.status ?? ""}
        options={STATUS_CHOICES}
        className="w-[120px]"
      />
    </form>
  );
}
