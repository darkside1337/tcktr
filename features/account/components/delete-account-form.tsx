"use client";

import { useActionState, useState } from "react";
import { deleteAccountAction, type DeleteAccountActionState } from "../actions";
import { DeleteAccountView } from "./delete-account-view";

const INITIAL_STATE: DeleteAccountActionState = { status: "idle" };

export function DeleteAccountForm({
  email,
  ownerOrganizationNames,
}: {
  email: string;
  ownerOrganizationNames: readonly string[];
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
      state={state}
      confirmation={confirmation}
      pending={pending}
      onConfirmationChange={setConfirmation}
      formAction={formAction}
    />
  );
}
