"use client";

import type { FormEvent } from "react";
import type { WorkspaceMode } from "@/lib/routing/workspace-mode";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import {
  buildQueueHref,
  type QueueFilters,
  type RequestFilters,
  type TicketPriority,
  type TicketStatus,
} from "@/features/tickets/schemas";

export type FilterChoice = { value: string; label: string };

function formValue(data: FormData, key: string): string {
  return String(data.get(key) ?? "").trim();
}

// Every filter is single-valued; a repeated name is read as its first value,
// which is what the native form would submit.
export function readQueueFilterForm(
  data: FormData,
): Omit<QueueFilters, "page"> {
  const status = formValue(data, "status");
  const priority = formValue(data, "priority");
  const assignee = formValue(data, "assignee");

  return {
    q: formValue(data, "q"),
    status: status ? (status as TicketStatus) : undefined,
    priority: priority ? (priority as TicketPriority) : undefined,
    assignee: assignee || undefined,
  };
}

export function readRequestFilterForm(
  data: FormData,
): Omit<RequestFilters, "page"> {
  const status = formValue(data, "status");

  return {
    q: formValue(data, "q"),
    status: status ? (status as TicketStatus) : undefined,
  };
}

// One submit path for every toolbar: stop the native GET, read the form, and
// push the canonical URL through the App Router. A client navigation keeps
// history entries router-managed, so back/forward re-render the controls from
// the address instead of letting the browser restore a pending value.
export function submitFilterForm<Filters>(
  event: FormEvent<HTMLFormElement>,
  read: (data: FormData) => Filters,
  hrefFor: (filters: Filters) => string,
  navigate: (href: string) => void,
): void {
  event.preventDefault();

  navigate(hrefFor(read(new FormData(event.currentTarget))));
}

export function submitFilters(
  event: FormEvent<HTMLFormElement>,
  organizationSlug: string,
  read: (data: FormData) => Omit<QueueFilters, "page">,
  navigate: (href: string) => void,
  mode: WorkspaceMode = "real",
): void {
  submitFilterForm(
    event,
    read,
    (filters) =>
      buildQueueHref(organizationSlug, { ...filters, page: 1 }, mode),
    navigate,
  );
}

type FilterSelectProps = {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  options: FilterChoice[];
  className?: string;
};

// One preset filter: a native select inside the toolbar's GET form. A change
// submits that form, whose handler turns the values into the canonical URL, so
// an "All" choice never enters the address.
export function FilterSelect({
  id,
  name,
  label,
  defaultValue,
  options,
  className,
}: FilterSelectProps) {
  return (
    <div
      className={cn("relative inline-flex shrink-0 items-center", className)}
    >
      <select
        id={id}
        name={name}
        aria-label={label}
        defaultValue={defaultValue}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-9 w-full min-w-0 appearance-none rounded-full border border-control bg-card py-1 pe-8 ps-4 text-[13px] leading-5 font-medium whitespace-nowrap text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute end-3 size-3 text-muted-foreground"
      />
    </div>
  );
}

type FilterOptionProps = {
  href: string;
  label: string;
  active?: boolean;
  className?: string;
};

// One choice inside the phone filter sheet: the frame's grouped option, now a
// link that applies the filter in the URL and marks the active one.
export function FilterOption({
  href,
  label,
  active = false,
  className,
}: FilterOptionProps) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex h-11 min-w-0 items-center gap-2 rounded-md border border-control px-2 text-start text-[13px] leading-5 font-medium whitespace-nowrap text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        active && "border-foreground bg-secondary text-foreground",
        className,
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
    </Link>
  );
}

// The sheet's escape hatch: one link back to the unfiltered list, shared by
// every toolbar that has a filter sheet.
export function ClearFiltersLink({ href }: { href: string }) {
  const t = useTranslations("Common.filters");
  return (
    <Link
      href={href}
      prefetch={false}
      className="inline-flex h-11 items-center justify-center rounded-md border border-control px-2 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {t("clear")}
    </Link>
  );
}
