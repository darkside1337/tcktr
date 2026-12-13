import type { FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";
import { buildQueueHref, type QueueFilters } from "../schemas";

export type FilterChoice = { value: string; label: string };

// One submit path for every toolbar: stop the native GET, read the form, and
// always land on page 1 of the canonical URL.
export function submitFilters(
  event: FormEvent<HTMLFormElement>,
  organizationSlug: string,
  read: (data: FormData) => Omit<QueueFilters, "page">,
): void {
  event.preventDefault();

  window.location.assign(
    buildQueueHref(organizationSlug, {
      ...read(new FormData(event.currentTarget)),
      page: 1,
    }),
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
        className="h-9 min-w-0 appearance-none rounded-full border border-control bg-card py-1 pr-8 pl-4 text-[13px] leading-5 font-medium whitespace-nowrap text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 size-3 text-muted-foreground"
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
    <a
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex h-11 min-w-0 items-center gap-2 rounded-md border border-control px-2 text-left text-[13px] leading-5 font-medium whitespace-nowrap text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        active && "border-foreground bg-secondary text-foreground",
        className,
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
    </a>
  );
}

// The sheet's escape hatch: one link back to the unfiltered list, shared by
// every toolbar that has a filter sheet.
export function ClearFiltersLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      className="inline-flex h-11 items-center justify-center rounded-md border border-control px-2 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      Clear filters
    </a>
  );
}
