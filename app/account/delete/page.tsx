import { notFound, redirect } from "next/navigation";
import { DeleteAccountForm } from "../../../features/account/components/delete-account-form";
import { getAccountOverviewForClaims } from "../../../features/account/queries";
import { ensureProfile } from "../../../lib/auth/ensure-profile";
import { getVerifiedClaims, getVerifiedUser } from "../../../lib/auth/server";
import { ProfileDeletedError } from "../../../lib/observability/errors";

export const dynamic = "force-dynamic";

export default async function DeleteAccountPage() {
  const claims = await getVerifiedClaims();
  if (!claims) {
    redirect(`/login?next=${encodeURIComponent("/account/delete")}`);
  }

  const user = await getVerifiedUser();
  if (!user?.email) {
    notFound();
  }

  try {
    await ensureProfile(user);
  } catch (error) {
    // A deleted profile keeps the recovery form; ensureProfile never revives it.
    if (!(error instanceof ProfileDeletedError)) {
      throw error;
    }
  }

  const overview = await getAccountOverviewForClaims(claims);
  if (!overview) {
    notFound();
  }

  return (
    <DeleteAccountForm
      email={user.email}
      ownerOrganizationNames={overview.activeOwnedOrganizationNames}
      isDeleted={overview.isDeleted}
    />
  );
}
