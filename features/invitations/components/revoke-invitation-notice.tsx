import { InlineNotice } from "../../../components/shared/inline-notice";

export function InvitationRevokedNotice({ email }: { email: string }) {
  return (
    <div className="flex w-full min-w-0 flex-col rounded-xl border border-border bg-card p-4 md:p-6">
      <InlineNotice tone="success" title="Invitation revoked">
        The link for {email} no longer works. The invitation stays in the list.
      </InlineNotice>
    </div>
  );
}
