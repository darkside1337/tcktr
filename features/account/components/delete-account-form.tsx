"use client";

import { useActionState, useState } from "react";
import {
  deleteAccountAction,
  type DeleteAccountActionState,
} from "@/features/account/actions";
import { DeleteAccountView } from "./delete-account-view";

const INITIAL_STATE: DeleteAccountActionState = { status: "idle" };

export function DeleteAccountForm({
  email,
  ownerOrganizationNames,
  isDeleted = false,
}: {
  email: string;
  ownerOrganizationNames: readonly string[];
  isDeleted?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    deleteAccountAction,
    INITIAL_STATE,
  );
  const [confirmation, setConfirmation] = useState("");

  return (
    <DeleteAccountView
      email={email}
      ownerOrganizationNames={ownerOrganizationNames}
      isDeleted={isDeleted}
      state={state}
      confirmation={confirmation}
      pending={pending}
      onConfirmationChange={setConfirmation}
      formAction={formAction}
    />
  );
}
