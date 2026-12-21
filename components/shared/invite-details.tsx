import { cn } from "cn";
import { useTranslations } from "next-intl";
import type { InvitationRole } from "@/features/invitations/domain/invitation";

type InviteDetailsProps = {
  organizationName: string;
  role: InvitationRole;
  email: string;
  className?: string;
};

type FactProps = {
  label: string;
  value: React.ReactNode;
  ltr?: boolean;
};

function Fact({ label, value, ltr }: FactProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-base leading-6 break-words text-foreground">
        {ltr ? <bdi dir="ltr">{value}</bdi> : value}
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
  const t = useTranslations("InviteAcceptance.details");

  return (
    <dl
      className={cn(
        "grid w-full grid-cols-1 gap-3 rounded-lg bg-surface-container p-4 sm:grid-cols-3",
        className,
      )}
    >
      <Fact
        label={t("organisation")}
        value={<bdi dir="auto">{organizationName}</bdi>}
      />
      <Fact label={t("role")} value={t(`roleNames.${role}`)} />
      <Fact label={t("invitedAddress")} value={email} ltr />
    </dl>
  );
}
