import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { AutoIsolate } from "@/lib/i18n/bidi";
import { ROLE_LABEL_KEYS } from "@/lib/permissions/roles";
import type { OrganizationListEntry } from "@/features/organizations/queries";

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
  const t = useTranslations();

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
        <AutoIsolate className="truncate text-base font-medium">
          {organization.name}
        </AutoIsolate>
        <span className="text-[13px] leading-5 text-muted-foreground">
          {t(ROLE_LABEL_KEYS[organization.role])}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
      />
    </Link>
  );
}
