import Link from "next/link";
import { redirect } from "next/navigation";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { AccountLine } from "@/components/shared/account-line";
import { AuthCard } from "@/components/shared/auth-card";
import { AuthShell } from "@/components/shared/auth-shell";
import { InviteDetails } from "@/components/shared/invite-details";
import { SwitchAccountAction } from "@/features/auth/components/switch-account-action";
import { AcceptInvitation } from "@/features/invitations/components/accept-invitation";
import {
  OUTCOME_BODY_KEYS,
  OUTCOME_TITLE_KEYS,
} from "@/features/invitations/components/invite-acceptance-copy";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { getUnreadCount } from "@/features/notifications/queries";
import {
  decideMembershipTransition,
  deriveInvitationStatus,
  normalizeEmail,
} from "@/features/invitations/domain/invitation";
import {
  getInvitationPreview,
  getViewerMembershipForClaims,
} from "@/features/invitations/queries";
import { invitationTokenSchema } from "@/features/invitations/schemas";
import { getVerifiedClaims, getVerifiedUser } from "@/lib/auth/server";
import { isolateAuto, isolateLtr } from "@/lib/i18n/bidi";
import { getAppLocale } from "@/lib/i18n/request-locale";

export const dynamic = "force-dynamic";

type InvitePageProps = {
  params: Promise<{ token: string }>;
};

function OrganisationsAction() {
  const t = useTranslations();
  return (
    <Link
      href="/organisations"
      className="inline-flex h-9 w-full items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
    >
      {t("InviteAcceptance.goToOrganisations")}
    </Link>
  );
}

function InviteCard({
  title,
  lead,
  actions,
  children,
}: {
  title: React.ReactNode;
  lead: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <AuthShell actions={actions}>
      <AuthCard title={title} lead={lead}>
        {children}
      </AuthCard>
    </AuthShell>
  );
}

function StateCard({
  title,
  lead,
  actions,
}: {
  title: React.ReactNode;
  lead: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <InviteCard title={title} lead={lead} actions={actions}>
      <OrganisationsAction />
    </InviteCard>
  );
}

function displayNameFor(user: { user_metadata?: Record<string, unknown> }) {
  const fullName = user.user_metadata?.full_name;
  return typeof fullName === "string" ? fullName : undefined;
}

function AccountDetails({
  email,
  name,
}: {
  email: string;
  name: string | undefined;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <AccountLine email={email} name={name} />
      <SwitchAccountAction />
    </div>
  );
}

async function notificationBellFor(claims: { sub: string }) {
  const unreadCount = await getUnreadCount();
  return (
    <NotificationBell userId={claims.sub} initialUnreadCount={unreadCount} />
  );
}

const STATUS_OUTCOME_KEYS = {
  accepted: "already-accepted",
  revoked: "revoked",
  expired: "expired",
} as const;

type StatusOutcomeKey =
  (typeof STATUS_OUTCOME_KEYS)[keyof typeof STATUS_OUTCOME_KEYS];

function OutcomeStateCard({
  outcomeKey,
  actions,
}: {
  outcomeKey: StatusOutcomeKey;
  actions?: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <StateCard
      title={t(OUTCOME_TITLE_KEYS[outcomeKey])}
      lead={t(OUTCOME_BODY_KEYS[outcomeKey])}
      actions={actions}
    />
  );
}

function TransitionBlockedCard({
  transition,
  organizationName,
  actions,
  inviteDetails,
}: {
  transition: "role-conflict" | "suspended" | "deleted-user";
  // Already bidi-isolated by the page when the copy runs RTL.
  organizationName: string;
  actions?: React.ReactNode;
  inviteDetails: React.ReactNode;
}) {
  const t = useTranslations();
  if (transition === "role-conflict") {
    return (
      <InviteCard
        title={t(OUTCOME_TITLE_KEYS["role-conflict"], { organizationName })}
        lead={t(OUTCOME_BODY_KEYS["role-conflict"])}
        actions={actions}
      >
        {inviteDetails}
        <OrganisationsAction />
      </InviteCard>
    );
  }
  return (
    <InviteCard
      title={
        transition === "suspended"
          ? t("InviteAcceptance.transition.suspendedTitle", {
              organizationName,
            })
          : t("InviteAcceptance.transition.inactiveTitle")
      }
      lead={t("InviteAcceptance.transition.blockedLead")}
      actions={actions}
    >
      {inviteDetails}
      <OrganisationsAction />
    </InviteCard>
  );
}

function AccountNoticeCard({
  title,
  lead,
  actions,
  accountDetails,
}: {
  title: React.ReactNode;
  lead: React.ReactNode;
  actions?: React.ReactNode;
  accountDetails: React.ReactNode;
}) {
  return (
    <InviteCard title={title} lead={lead} actions={actions}>
      {accountDetails}
    </InviteCard>
  );
}

function MembershipInviteCard({
  title,
  lead,
  actions,
  inviteDetails,
  acceptInvitation,
  accountDetails,
}: {
  title: React.ReactNode;
  lead: React.ReactNode;
  actions?: React.ReactNode;
  inviteDetails: React.ReactNode;
  acceptInvitation: React.ReactNode;
  accountDetails: React.ReactNode;
}) {
  return (
    <InviteCard title={title} lead={lead} actions={actions}>
      {inviteDetails}
      {acceptInvitation}
      {accountDetails}
    </InviteCard>
  );
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  const t = await getTranslations("InviteAcceptance");
  // Isolating an interpolation only matters when the sentence runs RTL;
  // English keeps its exact output.
  const rtl = (await getAppLocale()) === "ar";
  const ltr = (value: string) => (rtl ? isolateLtr(value) : value);
  const auto = (value: string) => (rtl ? isolateAuto(value) : value);

  // The raw token is validated before it is ever hashed or looked up. A
  // malformed token carries no invite data, but a verified session still gets
  // the bell (P-18), so claims are read here too; without a session the card
  // renders exactly as before and no login redirect is added.
  if (!invitationTokenSchema.safeParse(token).success) {
    const malformedClaims = await getVerifiedClaims();
    return (
      <StateCard
        title={t("invalid.title")}
        lead={t("invalid.lead")}
        actions={
          malformedClaims
            ? await notificationBellFor(malformedClaims)
            : undefined
        }
      />
    );
  }

  const [preview, claims] = await Promise.all([
    getInvitationPreview(token),
    getVerifiedClaims(),
  ]);

  // Defensive only: proxy.ts normally sets the invite-return cookie and sends
  // a signed-out visitor to /login first. The token never enters `next`.
  if (!claims) {
    redirect("/login");
  }

  // The bell appears only for a verified session.
  const notificationBell = await notificationBellFor(claims);

  if (!preview) {
    return (
      <StateCard
        title={t("invalid.title")}
        lead={t("invalid.lead")}
        actions={notificationBell}
      />
    );
  }

  const inviteDetails = (
    <InviteDetails
      organizationName={preview.organizationName}
      role={preview.role}
      email={preview.email}
    />
  );
  // The form only interpolates the name into translated failure copy.
  const acceptInvitation = (
    <AcceptInvitation
      token={token}
      organizationName={auto(preview.organizationName)}
    />
  );

  const status = deriveInvitationStatus(preview);
  if (status !== "pending") {
    return (
      <OutcomeStateCard
        outcomeKey={STATUS_OUTCOME_KEYS[status]}
        actions={notificationBell}
      />
    );
  }

  // Only an actionable invitation pays for the Auth user and membership reads.
  const [user, membership] = await Promise.all([
    getVerifiedUser(),
    getViewerMembershipForClaims(claims, preview.organizationId),
  ]);

  if (!user) {
    redirect("/login");
  }

  const signedInEmail = user.email ?? "";
  const name = displayNameFor(user);
  const accountDetails = <AccountDetails email={signedInEmail} name={name} />;

  if (normalizeEmail(signedInEmail) !== normalizeEmail(preview.email)) {
    return (
      <AccountNoticeCard
        title={t("accountMismatch.title", {
          email: ltr(preview.email),
        })}
        lead={t("accountMismatch.lead", {
          signedInEmail: ltr(signedInEmail),
        })}
        actions={notificationBell}
        accountDetails={accountDetails}
      />
    );
  }

  if (!user.email_confirmed_at) {
    return (
      <AccountNoticeCard
        title={t("verifyEmail.title")}
        lead={t("verifyEmail.lead", { email: ltr(preview.email) })}
        actions={notificationBell}
        accountDetails={accountDetails}
      />
    );
  }

  const transition = decideMembershipTransition({
    invitedRole: preview.role,
    membership,
  });

  if (
    transition === "role-conflict" ||
    transition === "suspended" ||
    transition === "deleted-user"
  ) {
    return (
      <TransitionBlockedCard
        transition={transition}
        organizationName={auto(preview.organizationName)}
        actions={notificationBell}
        inviteDetails={inviteDetails}
      />
    );
  }

  if (transition === "same-role") {
    return (
      <MembershipInviteCard
        title={t("sameRole.title", {
          organizationName: auto(preview.organizationName),
        })}
        lead={t("sameRole.lead", { role: preview.role })}
        actions={notificationBell}
        inviteDetails={inviteDetails}
        acceptInvitation={acceptInvitation}
        accountDetails={accountDetails}
      />
    );
  }

  if (transition === "reactivate") {
    return (
      <MembershipInviteCard
        title={t("reactivate.title", {
          organizationName: auto(preview.organizationName),
        })}
        lead={t("reactivate.lead", {
          organizationName: auto(preview.organizationName),
          role: preview.role,
        })}
        actions={notificationBell}
        inviteDetails={inviteDetails}
        acceptInvitation={acceptInvitation}
        accountDetails={accountDetails}
      />
    );
  }

  return (
    <MembershipInviteCard
      title={t("join.title", {
        organizationName: auto(preview.organizationName),
      })}
      lead={t("join.lead", { role: preview.role })}
      actions={notificationBell}
      inviteDetails={inviteDetails}
      acceptInvitation={acceptInvitation}
      accountDetails={accountDetails}
    />
  );
}
