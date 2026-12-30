"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  buildQueueHref,
  hasActiveFilters,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type QueueFilters,
  type TicketPriority,
  type TicketStatus,
} from "@/features/tickets/schemas";
import type { AssigneeOption } from "@/features/tickets/queries";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";
import {
  ClearFiltersLink,
  FilterOption,
  FilterSelect,
  readQueueFilterForm,
  submitFilters,
} from "./filter-select";
import { QUEUE_PRIORITY_KEYS, QUEUE_STATUS_KEYS } from "./queue-labels";
import { SearchField } from "./search-field";

type QueueToolbarProps = {
  organizationSlug: string;
  filters: QueueFilters;
  assignees: AssigneeOption[];
};

type StaffAssignee = QueueToolbarProps["assignees"][number];

function assigneeChoices(
  assignees: StaffAssignee[],
  current: string | undefined,
  t: ReturnType<typeof useTranslations<"Tickets.queue.toolbar">>,
  unassignedLabel: string,
  deletedLabel: string,
): { value: string; label: string }[] {
  const choices = [
    { value: "", label: t("anyone") },
    { value: "unassigned", label: unassignedLabel },
    ...assignees.map((assignee) => ({
      value: assignee.userId,
      label: assignee.isDeleted ? deletedLabel : assignee.displayName,
    })),
  ];

  // A suspended or removed assignee stays in the URL but drops out of the
  // assignable staff list. Keep their UUID as an option so changing another
  // filter submits the same assignee instead of silently dropping it.
  if (
    current &&
    current !== "unassigned" &&
    !assignees.some((assignee) => assignee.userId === current)
  ) {
    choices.push({ value: current, label: t("formerAssignee") });
  }

  return choices;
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
  const router = useRouter();
  const mode = useWorkspaceMode();
  const t = useTranslations("Tickets.queue.toolbar");
  const tRoot = useTranslations();
  const tCommon = useTranslations("Common");
  const unassignedLabel = tCommon("assignee.unassigned");
  const closeLabel = tCommon("actions.close");
  const sheetHref = (overrides: Partial<QueueFilters>) =>
    buildQueueHref(
      organizationSlug,
      { ...filters, ...overrides, page: 1 },
      mode,
    );

  const statusChoices: { value: TicketStatus | ""; label: string }[] = [
    { value: "", label: t("allStatuses") },
    ...TICKET_STATUSES.map((status) => ({
      value: status,
      label: tRoot(QUEUE_STATUS_KEYS[status]),
    })),
  ];

  const priorityChoices: { value: TicketPriority | ""; label: string }[] = [
    { value: "", label: t("allPriorities") },
    ...TICKET_PRIORITIES.map((priority) => ({
      value: priority,
      label: tRoot(QUEUE_PRIORITY_KEYS[priority]),
    })),
  ];

  const assigneeOptions = assigneeChoices(
    assignees,
    filters.assignee,
    t,
    unassignedLabel,
    tCommon("deletedUser"),
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    submitFilters(
      event,
      organizationSlug,
      readQueueFilterForm,
      (href) => router.push(href),
      mode,
    );
  }

  return (
    <form
      // The controls are uncontrolled, so a client navigation to another
      // filter set must remount them; otherwise they keep stale DOM values.
      key={buildQueueHref(organizationSlug, filters, mode)}
      method="get"
      action={workspacePath(mode, organizationSlug, "/tickets")}
      onSubmit={handleSubmit}
      className="flex items-center gap-2 border-b border-border p-4 md:pt-6"
    >
      <SearchField
        id="queue-search"
        defaultValue={filters.q}
        className="md:w-80 md:flex-none"
      />

      <div className="hidden items-center gap-2 md:flex">
        <FilterSelect
          id="queue-filter-status"
          name="status"
          label={t("statusLabel")}
          defaultValue={filters.status ?? ""}
          options={statusChoices}
          className="md:w-[120px]"
        />
        <FilterSelect
          id="queue-filter-priority"
          name="priority"
          label={t("priorityLabel")}
          defaultValue={filters.priority ?? ""}
          options={priorityChoices}
          className="md:w-[121px]"
        />
        <FilterSelect
          id="queue-filter-assignee"
          name="assignee"
          label={t("assigneeLabel")}
          defaultValue={filters.assignee ?? ""}
          options={assigneeOptions}
          className="md:w-[98px]"
        />
      </div>

      <p className="ms-auto hidden text-[13px] leading-5 whitespace-nowrap text-muted-foreground md:block">
        {t("sortedByLastActivity")}
      </p>

      <div className="flex shrink-0 items-center gap-2 md:hidden">
        <Sheet>
          <SheetTrigger className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-control bg-card px-4 text-[13px] leading-5 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11">
            <SlidersHorizontal aria-hidden="true" className="size-3.5" />
            {t("filters")}
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[80svh] gap-0"
            closeLabel={closeLabel}
          >
            <SheetHeader>
              <SheetTitle>{t("filters")}</SheetTitle>
            </SheetHeader>
            <div className="mt-4 flex flex-col gap-4 overflow-y-auto">
              <FilterGroup
                legend={t("statusLegend")}
                options={statusChoices}
                current={filters.status ?? ""}
                hrefFor={(value) => sheetHref({ status: value || undefined })}
              />
              <FilterGroup
                legend={t("priorityLegend")}
                options={priorityChoices}
                current={filters.priority ?? ""}
                hrefFor={(value) => sheetHref({ priority: value || undefined })}
              />
              <FilterGroup
                legend={t("assigneeLegend")}
                options={assigneeOptions}
                current={filters.assignee ?? ""}
                hrefFor={(value) => sheetHref({ assignee: value || undefined })}
              />
              {hasActiveFilters(filters) ? (
                <ClearFiltersLink
                  href={workspacePath(mode, organizationSlug, "/tickets")}
                />
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </form>
  );
}
