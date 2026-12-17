import { InlineNotice } from "../../../components/shared/inline-notice";

export function InvitationRevokedNotice({ email }: { email: string }) {
  return (
    <InlineNotice tone="success" title="Invitation revoked">
      The link for {email} no longer works. The invitation stays in the list.
    </InlineNotice>
  );
}
