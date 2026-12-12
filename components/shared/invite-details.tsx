import { cn } from "cn";
import type { InvitationRole } from "../../features/invitations/domain/invitation";
import { ROLE_LABELS } from "../../lib/permissions/roles";

type InviteDetailsProps = {
  organizationName: string;
  role: InvitationRole;
  email: string;
  className?: string;
};

type FactProps = {
  label: string;
  value: string;
};

function Fact({ label, value }: FactProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-[11px] leading-4 font-medium text-muted-foreground">
        {label}
      </dt>
      <dd className="min-w-0 text-[13px] leading-5 font-medium break-words text-foreground">
        {value}
      </dd>
    </div>
  );
}

// The P-06 facts panel: DESIGN's caption-over-value facts on surface-container.
// Presentation only; it neither fetches nor authorizes.
export function InviteDetails({
  organizationName,
  role,
  email,
  className,
}: InviteDetailsProps) {
  return (
    <dl
      className={cn(
        "grid w-full grid-cols-1 gap-3 rounded-lg bg-surface-container p-4 sm:grid-cols-3",
        className,
      )}
    >
      <Fact label="Organisation" value={organizationName} />
      <Fact label="Role" value={ROLE_LABELS[role]} />
      <Fact label="Invited address" value={email} />
    </dl>
  );
}
