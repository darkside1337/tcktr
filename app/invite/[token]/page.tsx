import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountLine } from "../../../components/shared/account-line";
import { AuthCard } from "../../../components/shared/auth-card";
import { AuthShell } from "../../../components/shared/auth-shell";
import { InviteDetails } from "../../../components/shared/invite-details";
import { SwitchAccountAction } from "../../../features/auth/components/switch-account-action";
import { AcceptInvitation } from "../../../features/invitations/components/accept-invitation";
import { NotificationBell } from "../../../features/notifications/components/notification-bell";
import { getUnreadCount } from "../../../features/notifications/queries";
import {
  ACCEPTANCE_OUTCOMES,
  acceptanceTitle,
  decideMembershipTransition,
  deriveInvitationStatus,
  normalizeEmail,
  type InvitationRole,
} from "../../../features/invitations/domain/invitation";
import {
  getInvitationPreview,
  getViewerMembershipForClaims,
} from "../../../features/invitations/queries";
import { invitationTokenSchema } from "../../../features/invitations/schemas";
import { getVerifiedClaims, getVerifiedUser } from "../../../lib/auth/server";

export const dynamic = "force-dynamic";

type InvitePageProps = {
  params: Promise<{ token: string }>;
};

const INVALID_TITLE = "This invitation link is not valid";
const INVALID_LEAD =
  "Check the link, or ask the person who invited you for a new one.";

function rolePhrase(role: InvitationRole): string {
  const article = role === "admin" || role === "agent" ? "an" : "a";
  return `${article} ${role}`;
}

function OrganisationsAction() {
  return (
    <Link
      href="/organisations"
      className="inline-flex h-9 w-full items-center justify-center rounded-full border border-input px-4 text-[13px] leading-5 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
    >
      Go to organisations
    </Link>
  );
}

function InviteCard({
  title,
  lead,
  actions,
  children,
}: {
  title: string;
  lead: string;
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
  title: string;
  lead: string;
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

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;

  // The raw token is validated before it is ever hashed or looked up. A
  // malformed token carries no invite data, but a verified session still gets
  // the bell (P-18), so claims are read here too; without a session the card
  // renders exactly as before and no login redirect is added.
  if (!invitationTokenSchema.safeParse(token).success) {
    const malformedClaims = await getVerifiedClaims();
    const malformedUnreadCount = malformedClaims
      ? await getUnreadCount()
      : null;
    return (
      <StateCard
        title={INVALID_TITLE}
        lead={INVALID_LEAD}
        actions={
          malformedClaims && malformedUnreadCount !== null ? (
            <NotificationBell
              userId={malformedClaims.sub}
              initialUnreadCount={malformedUnreadCount}
            />
          ) : undefined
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
  const unreadCount = await getUnreadCount();
  const notificationBell = (
    <NotificationBell userId={claims.sub} initialUnreadCount={unreadCount} />
  );

  if (!preview) {
    return (
      <StateCard
        title={INVALID_TITLE}
        lead={INVALID_LEAD}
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
  const acceptInvitation = (
    <AcceptInvitation
      token={token}
      organizationName={preview.organizationName}
    />
  );

  const status = deriveInvitationStatus(preview);
  if (status === "accepted") {
    const outcome = ACCEPTANCE_OUTCOMES["already-accepted"];
    return (
      <StateCard
        title={acceptanceTitle(outcome, preview.organizationName)}
        lead={outcome.body}
        actions={notificationBell}
      />
    );
  }
  if (status === "revoked") {
    const outcome = ACCEPTANCE_OUTCOMES.revoked;
    return (
      <StateCard
        title={acceptanceTitle(outcome, preview.organizationName)}
        lead={outcome.body}
        actions={notificationBell}
      />
    );
  }
  if (status === "expired") {
    const outcome = ACCEPTANCE_OUTCOMES.expired;
    return (
      <StateCard
        title={acceptanceTitle(outcome, preview.organizationName)}
        lead={outcome.body}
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
      <InviteCard
        title={`This invitation is for ${preview.email}`}
        lead={`You are signed in as ${signedInEmail}. Use the invited account, or ask an administrator to send the invitation to your address.`}
        actions={notificationBell}
      >
        {accountDetails}
      </InviteCard>
    );
  }

  if (!user.email_confirmed_at) {
    return (
      <InviteCard
        title="Verify your email address"
        lead={`This invitation is for ${preview.email}. Verify that address before accepting.`}
        actions={notificationBell}
      >
        {accountDetails}
      </InviteCard>
    );
  }

  const transition = decideMembershipTransition({
    invitedRole: preview.role,
    membership,
  });

  if (transition === "role-conflict") {
    const outcome = ACCEPTANCE_OUTCOMES["role-conflict"];
    return (
      <InviteCard
        title={acceptanceTitle(outcome, preview.organizationName)}
        lead={outcome.body}
        actions={notificationBell}
      >
        {inviteDetails}
        <OrganisationsAction />
      </InviteCard>
    );
  }

  if (transition === "suspended" || transition === "deleted-user") {
    return (
      <InviteCard
        title={
          transition === "suspended"
            ? `Your access to ${preview.organizationName} is suspended`
            : "This membership is no longer active"
        }
        lead="Ask an owner or admin to restore access before accepting this invitation."
        actions={notificationBell}
      >
        {inviteDetails}
        <OrganisationsAction />
      </InviteCard>
    );
  }

  const role = rolePhrase(preview.role);

  if (transition === "same-role") {
    return (
      <InviteCard
        title={`You are already a member of ${preview.organizationName}`}
        lead={`You already have the ${preview.role} role. Accepting this invitation marks it as used.`}
        actions={notificationBell}
      >
        {inviteDetails}
        {acceptInvitation}
        {accountDetails}
      </InviteCard>
    );
  }

  if (transition === "reactivate") {
    return (
      <InviteCard
        title={`Join ${preview.organizationName}`}
        lead={`You were removed from ${preview.organizationName}. Accepting this invitation restores your membership as ${role}.`}
        actions={notificationBell}
      >
        {inviteDetails}
        {acceptInvitation}
        {accountDetails}
      </InviteCard>
    );
  }

  return (
    <InviteCard
      title={`Join ${preview.organizationName}`}
      lead={`You have been invited as ${role}. Accept to join the organisation.`}
      actions={notificationBell}
    >
      {inviteDetails}
      {acceptInvitation}
      {accountDetails}
    </InviteCard>
  );
}
