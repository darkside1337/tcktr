import Link from "next/link";
import { SettingsSection } from "../../../components/shared/settings-section";
import { buttonVariants } from "../../../components/ui/button";
import { ROLE_LABELS } from "../../../lib/permissions/roles";
import type { AccountMembership } from "../queries";

export function MembershipRow({
  membership,
}: {
  membership: AccountMembership;
}) {
  return (
    <li
      data-membership-row
      className="flex flex-col gap-1 px-4 py-3 text-[13px] leading-5 text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_120px_100px] sm:items-center sm:gap-4"
    >
      <span className="min-w-0 font-medium break-words text-foreground">
        <span className="sr-only">Organisation: </span>
        {membership.organizationName}
      </span>
      <span>
        <span className="sr-only">Role: </span>
        {ROLE_LABELS[membership.role]}
      </span>
      <span className="font-medium text-success">
        <span className="sr-only">Status: </span>
        Active
      </span>
    </li>
  );
}

export function MembershipsSection({
  memberships,
}: {
  memberships: readonly AccountMembership[];
}) {
  return (
    <SettingsSection title="Organisations">
      {memberships.length === 0 ? (
        <div
          data-account-empty-memberships
          className="flex flex-col items-start gap-2"
        >
          <p className="text-base leading-[1.65] font-medium text-foreground">
            No organisations yet
          </p>
          <p className="text-[13px] leading-5 text-muted-foreground">
            You are not a member of an organisation. Join one with an invitation
            or create your own.
          </p>
          <Link
            href="/organisations"
            className={buttonVariants({
              variant: "outline",
              className: "mt-1 pointer-coarse:h-11",
            })}
          >
            Go to organisations
          </Link>
        </div>
      ) : (
        <>
          <ul
            aria-label="Active organisations"
            className="m-0 flex list-none flex-col divide-y divide-border rounded-lg border border-border p-0"
          >
            {memberships.map((membership) => (
              <MembershipRow
                key={membership.organizationId}
                membership={membership}
              />
            ))}
          </ul>
          <p className="text-[13px] leading-5 text-muted-foreground">
            An owner or admin changes roles in Members.
          </p>
        </>
      )}
    </SettingsSection>
  );
}
