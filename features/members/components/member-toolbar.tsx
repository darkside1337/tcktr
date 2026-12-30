"use client";

import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { cn } from "cn";
import { useWorkspaceMode } from "@/components/shared/workspace-mode";
import { workspacePath } from "@/lib/routing/workspace-mode";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  MEMBERSHIP_STATUSES,
  ORGANIZATION_ROLES,
  ROLE_LABEL_KEYS,
  type MembershipStatus,
  type OrganizationRole,
} from "@/lib/permissions/roles";
import { MEMBER_STATUS_KEYS } from "@/features/members/domain";
import {
  buildMemberListHref,
  hasMemberListFilters,
  parseMemberListSearchParams,
  type MemberListFilters,
} from "@/features/members/schemas";

type FilterChoice = { value: string; label: string };

export function readMemberToolbarForm(formData: FormData): MemberListFilters {
  const q = formData.get("q");
  const role = formData.get("role");
  const status = formData.get("status");

  return parseMemberListSearchParams({
    q: typeof q === "string" ? q : "",
    role: typeof role === "string" && role ? role : undefined,
    status: typeof status === "string" && status ? status : undefined,
  });
}

function MemberSelect({
  id,
  name,
  label,
  defaultValue,
  options,
  className,
}: {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  options: FilterChoice[];
  className?: string;
}) {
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

function FilterGroup({
  legend,
  options,
  current,
  hrefFor,
}: {
  legend: string;
  options: FilterChoice[];
  current: string;
  hrefFor: (value: string) => string;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 border-0 p-0">
      <legend className="mb-1 text-[13px] leading-5 font-medium text-muted-foreground">
        {legend}
      </legend>
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        {options.map((option) => (
          <Link
            key={option.value || "all"}
            href={hrefFor(option.value)}
            prefetch={false}
            aria-current={option.value === current ? "true" : undefined}
            className={cn(
              "flex h-11 min-w-0 items-center gap-2 rounded-md border border-control px-2 text-start text-[13px] leading-5 font-medium whitespace-nowrap text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              option.value === current &&
                "border-foreground bg-secondary text-foreground",
            )}
          >
            <span className="min-w-0 truncate">{option.label}</span>
          </Link>
        ))}
      </div>
    </fieldset>
  );
}

export function MemberToolbar({
  organizationSlug,
  filters,
}: {
  organizationSlug: string;
  filters: MemberListFilters;
}) {
  const router = useRouter();
  const mode = useWorkspaceMode();
  const t = useTranslations();
  const roleChoices: FilterChoice[] = [
    { value: "", label: t("Members.toolbar.allRoles") },
    ...ORGANIZATION_ROLES.map((role) => ({
      value: role,
      label: t(ROLE_LABEL_KEYS[role]),
    })),
  ];
  const statusChoices: FilterChoice[] = [
    { value: "", label: t("Members.toolbar.allStatuses") },
    ...MEMBERSHIP_STATUSES.map((status) => ({
      value: status,
      label: t(MEMBER_STATUS_KEYS[status]),
    })),
  ];
  const canonicalHref = buildMemberListHref(organizationSlug, filters, mode);
  const sheetHref = (overrides: Partial<MemberListFilters>) =>
    buildMemberListHref(
      organizationSlug,
      {
        ...filters,
        ...overrides,
        page: 1,
      },
      mode,
    );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(
      buildMemberListHref(
        organizationSlug,
        readMemberToolbarForm(new FormData(event.currentTarget)),
        mode,
      ),
    );
  }

  return (
    <form
      key={canonicalHref}
      method="get"
      action={workspacePath(mode, organizationSlug, "/members")}
      onSubmit={handleSubmit}
      className="mb-4 flex w-full items-center gap-2"
    >
      <div className="relative flex min-w-0 flex-1 items-center min-[900px]:w-80 min-[900px]:flex-none">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 size-4 text-muted-foreground"
        />
        <input
          id="member-search"
          type="search"
          name="q"
          aria-label={t("Members.toolbar.search")}
          placeholder={t("Members.toolbar.search")}
          defaultValue={filters.q ?? ""}
          className="h-9 w-full min-w-0 rounded-md border border-input bg-card py-1 pe-3 ps-9 text-sm text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
        />
      </div>

      <div className="hidden items-center gap-2 md:flex">
        <MemberSelect
          id="member-filter-role"
          name="role"
          label={t("Members.toolbar.filterByRole")}
          defaultValue={filters.role ?? ""}
          options={roleChoices}
          className="md:w-[132px]"
        />
        <MemberSelect
          id="member-filter-status"
          name="status"
          label={t("Members.toolbar.filterByStatus")}
          defaultValue={filters.status ?? ""}
          options={statusChoices}
          className="md:w-[140px]"
        />
      </div>

      <div className="flex shrink-0 items-center gap-2 md:hidden">
        <Sheet>
          <SheetTrigger className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-control bg-card px-4 text-[13px] leading-5 font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11">
            <SlidersHorizontal aria-hidden="true" className="size-3.5" />
            {t("Members.toolbar.filters")}
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[80svh] gap-0"
            closeLabel={t("Common.actions.close")}
          >
            <SheetHeader>
              <SheetTitle>{t("Members.toolbar.filters")}</SheetTitle>
            </SheetHeader>
            <div className="mt-4 flex flex-col gap-4 overflow-y-auto">
              <FilterGroup
                legend={t("Members.toolbar.role")}
                options={roleChoices}
                current={filters.role ?? ""}
                hrefFor={(value) =>
                  sheetHref({
                    role: value ? (value as OrganizationRole) : undefined,
                  })
                }
              />
              <FilterGroup
                legend={t("Members.toolbar.status")}
                options={statusChoices}
                current={filters.status ?? ""}
                hrefFor={(value) =>
                  sheetHref({
                    status: value ? (value as MembershipStatus) : undefined,
                  })
                }
              />
              {hasMemberListFilters(filters) ? (
                <Link
                  href={buildMemberListHref(
                    organizationSlug,
                    parseMemberListSearchParams(undefined),
                    mode,
                  )}
                  prefetch={false}
                  className="inline-flex h-11 items-center justify-center rounded-md border border-control px-2 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {t("Common.filters.clear")}
                </Link>
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </form>
  );
}
