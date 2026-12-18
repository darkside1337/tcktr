import { notFound, redirect } from "next/navigation";
import { DeleteAccountForm } from "../../../features/account/components/delete-account-form";
import { getAccountOverviewForClaims } from "../../../features/account/queries";
import { getVerifiedClaims, getVerifiedUser } from "../../../lib/auth/server";

export const dynamic = "force-dynamic";

export default async function DeleteAccountPage() {
  const claims = await getVerifiedClaims();
  if (!claims) {
    redirect(`/login?next=${encodeURIComponent("/account/delete")}`);
  }

  const [overview, user] = await Promise.all([
    getAccountOverviewForClaims(claims),
    getVerifiedUser(),
  ]);
  if (!overview || !user?.email) {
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
