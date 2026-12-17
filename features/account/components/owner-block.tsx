import { InlineNotice } from "../../../components/shared/inline-notice";

export function ownerDeletionSentence(
  organizationNames: readonly string[],
): string {
  if (organizationNames.length === 0) {
    return "";
  }
  const names = new Intl.ListFormat("en-GB", {
    style: "long",
    type: "conjunction",
  }).format(organizationNames);
  return `You are the owner of ${names}. Ownership cannot be transferred in this version, so this account cannot be deleted.`;
}

export function AccountDeletionOwnerBlock({
  organizationNames,
}: {
  organizationNames: readonly string[];
}) {
  if (organizationNames.length === 0) {
    return null;
  }

  return (
    <InlineNotice tone="warning" title="Account deletion is unavailable">
      {ownerDeletionSentence(organizationNames)}
    </InlineNotice>
  );
}
