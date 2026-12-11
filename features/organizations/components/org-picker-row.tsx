import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "cn";
import type { OrganizationRole } from "../../../lib/permissions/roles";
import type { OrganizationListEntry } from "../queries";

const ROLE_LABEL: Record<OrganizationRole, string> = {
  owner: "Owner",
  admin: "Admin",
  agent: "Agent",
  customer: "Customer",
};

type OrgPickerRowProps = {
  organization: OrganizationListEntry;
  monogram: string;
  href: string;
  className?: string;
};

// One organisation in the picker: the whole 56px row is the link, and the
// monogram is passed in so the row stays a presentation component.
export function OrgPickerRow({
  organization,
  monogram,
  href,
  className,
}: OrgPickerRowProps) {
  return (
    <Link
      href={href}
      className={cn(
        "flex h-14 items-center gap-4 rounded-md border border-input bg-card px-4 text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[13px] font-semibold"
      >
        {monogram}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-base font-medium">
          {organization.name}
        </span>
        <span className="text-[13px] leading-5 text-muted-foreground">
          {ROLE_LABEL[organization.role]}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}
