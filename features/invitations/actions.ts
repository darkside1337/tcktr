"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureProfile } from "../../lib/auth/ensure-profile";
import { requireUser } from "../../lib/auth/server";
import type { VerifiedClaims } from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import {
  acceptInvitation,
  createInvitation,
  regenerateInvitation,
} from "./mutations";
import {
  acceptInvitationInputSchema,
  createInvitationInputSchema,
  fieldErrorsFromIssues,
  organizationIdSchema,
  regenerateInvitationInputSchema,
  type InvitationFieldErrors,
  type InvitationRole,
} from "./schemas";

const APP_URL_MISSING_NOTICE =
  "The invitation could not be prepared. Nothing was changed. Try again.";
const CREATE_UNKNOWN_NOTICE =
  "The invitation could not be created. Nothing was changed. Try again.";
const REGENERATE_UNKNOWN_NOTICE =
  "The invitation could not be resent. Nothing was changed. Try again.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const SIGN_IN_HREF = "/login?reason=session-expired";
const INVITATIONS_PATH = "/o/[orgSlug]/invitations";

export type InvitationFormValues = {
  organizationId: string;
  email: string;
  role: string;
};

export type CreateInvitationActionErrorCode =
  | "validation"
  | "conflict"
  | "forbidden"
  | "not-found"
  | "unauthenticated"
  | "unknown";

export type CreatedInvitationState = {
  id: string;
  email: string;
  role: InvitationRole;
  expiresAt: string;
};

export type CreateInvitationActionState =
  | { status: "idle" }
  | {
      status: "success";
      invitation: CreatedInvitationState;
      link: string;
    }
  | {
      status: "error";
      code: CreateInvitationActionErrorCode;
      fieldErrors: InvitationFieldErrors;
      notice: string;
      values: InvitationFormValues;
    };

export type RegenerateInvitationFormValues = {
  organizationId: string;
  invitationId: string;
};

export type RegenerateInvitationActionErrorCode =
  | "validation"
  | "conflict"
  | "forbidden"
  | "not-found"
  | "unauthenticated"
  | "unknown";

export type RegenerateInvitationActionState =
  | { status: "idle" }
  | {
      status: "success";
      invitation: CreatedInvitationState;
      link: string;
      resent: true;
    }
  | {
      status: "error";
      code: RegenerateInvitationActionErrorCode;
      notice: string;
      values: RegenerateInvitationFormValues;
    };

export type AcceptInvitationActionErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not-found"
  | "expired"
  | "revoked"
  | "already-accepted"
  | "role-conflict"
  | "assigned-tickets"
  | "unknown";

export type AcceptInvitationActionState =
  | { status: "idle" }
  | {
      status: "error";
      code: AcceptInvitationActionErrorCode;
      notice: string;
      token: string;
      signInHref?: string;
    };

// One bridge from the fresh Auth user to the transaction claims, matching
// features/organizations/actions.ts. Actions never call getClaims() again.
function claimsForUser(user: { id: string }): VerifiedClaims {
  return { sub: user.id, claims: { sub: user.id } };
}

// The link is built from the deployment's public origin. A missing or invalid
// value is a returned state, never a throw, and it is resolved before the
// mutation so a created token is never lost behind a broken base URL.
function appOrigin(): string | null {
  const value = process.env.NEXT_PUBLIC_APP_URL;
  if (!value) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }

  return url.origin;
}

function invitationLink(origin: string, token: string): string {
  return `${origin}/invite/${token}`;
}

function readCreateValues(formData: FormData): InvitationFormValues {
  const organizationId = formData.get("organizationId");
  const email = formData.get("email");
  const role = formData.get("role");

  return {
    organizationId: typeof organizationId === "string" ? organizationId : "",
    email: typeof email === "string" ? email : "",
    role: typeof role === "string" ? role : "",
  };
}

function createErrorState(
  code: CreateInvitationActionErrorCode,
  values: InvitationFormValues,
  notice: string,
  fieldErrors: InvitationFieldErrors = {},
): CreateInvitationActionState {
  return { status: "error", code, fieldErrors, notice, values };
}

export async function createInvitationAction(
  _prevState: CreateInvitationActionState,
  formData: FormData,
): Promise<CreateInvitationActionState> {
  const values = readCreateValues(formData);
  let created: Awaited<ReturnType<typeof createInvitation>>;
  let origin: string | null;

  try {
    const target = organizationIdSchema.safeParse(values.organizationId);
    const parsed = createInvitationInputSchema.safeParse({
      email: values.email,
      role: values.role,
    });

    if (!target.success || !parsed.success) {
      const fieldErrors = parsed.success
        ? {}
        : fieldErrorsFromIssues(parsed.error.issues);

      return createErrorState(
        "validation",
        values,
        "Check the highlighted fields and try again.",
        fieldErrors,
      );
    }

    const user = await requireUser();

    origin = appOrigin();
    if (origin === null) {
      return createErrorState("unknown", values, APP_URL_MISSING_NOTICE);
    }

    created = await createInvitation(claimsForUser(user), target.data, {
      email: parsed.data.email,
      role: parsed.data.role,
    });
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return createErrorState(
        "unauthenticated",
        values,
        SESSION_EXPIRED_NOTICE,
      );
    }

    if (error instanceof ConflictError) {
      if (error.message === "email") {
        return createErrorState(
          "conflict",
          values,
          "That address already has a pending invitation. Resend it instead.",
          {
            email:
              "That address already has a pending invitation. Resend it instead.",
          },
        );
      }

      return createErrorState(
        "conflict",
        values,
        "That invitation can no longer be resent. Reload the page and try again.",
      );
    }

    if (error instanceof ForbiddenError) {
      return createErrorState(
        "forbidden",
        values,
        "Only owners and admins can manage invitations.",
      );
    }

    if (error instanceof NotFoundError) {
      return createErrorState(
        "not-found",
        values,
        "That organisation could not be identified. Reload the page and try again.",
      );
    }

    if (error instanceof ValidationError) {
      return createErrorState("validation", values, error.message);
    }

    return createErrorState("unknown", values, CREATE_UNKNOWN_NOTICE);
  }

  revalidatePath(INVITATIONS_PATH, "page");

  return {
    status: "success",
    invitation: {
      id: created.invitationId,
      email: created.email,
      role: created.role,
      expiresAt: new Date(created.expiresAt).toISOString(),
    },
    link: invitationLink(origin, created.token),
  };
}

function readRegenerateValues(
  formData: FormData,
): RegenerateInvitationFormValues {
  const organizationId = formData.get("organizationId");
  const invitationId = formData.get("invitationId");

  return {
    organizationId: typeof organizationId === "string" ? organizationId : "",
    invitationId: typeof invitationId === "string" ? invitationId : "",
  };
}

function regenerateErrorState(
  code: RegenerateInvitationActionErrorCode,
  values: RegenerateInvitationFormValues,
  notice: string,
): RegenerateInvitationActionState {
  return { status: "error", code, notice, values };
}

export async function regenerateInvitationAction(
  _prevState: RegenerateInvitationActionState,
  formData: FormData,
): Promise<RegenerateInvitationActionState> {
  const values = readRegenerateValues(formData);
  let regenerated: Awaited<ReturnType<typeof regenerateInvitation>>;
  let origin: string | null;

  try {
    const parsed = regenerateInvitationInputSchema.safeParse(values);
    if (!parsed.success) {
      return regenerateErrorState(
        "validation",
        values,
        "That invitation could not be identified. Reload the page and try again.",
      );
    }

    const user = await requireUser();

    origin = appOrigin();
    if (origin === null) {
      return regenerateErrorState("unknown", values, APP_URL_MISSING_NOTICE);
    }

    regenerated = await regenerateInvitation(
      claimsForUser(user),
      parsed.data.organizationId,
      parsed.data.invitationId,
    );
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return regenerateErrorState(
        "unauthenticated",
        values,
        SESSION_EXPIRED_NOTICE,
      );
    }

    if (error instanceof ConflictError) {
      return regenerateErrorState(
        "conflict",
        values,
        error.message === "email"
          ? "That address already has a pending invitation. Resend it instead."
          : "That invitation can no longer be resent. Reload the page and try again.",
      );
    }

    if (error instanceof ForbiddenError) {
      return regenerateErrorState(
        "forbidden",
        values,
        "Only owners and admins can manage invitations.",
      );
    }

    if (error instanceof NotFoundError) {
      return regenerateErrorState(
        "not-found",
        values,
        "That invitation no longer exists. Reload the page and try again.",
      );
    }

    if (error instanceof ValidationError) {
      return regenerateErrorState("validation", values, error.message);
    }

    return regenerateErrorState("unknown", values, REGENERATE_UNKNOWN_NOTICE);
  }

  revalidatePath(INVITATIONS_PATH, "page");

  return {
    status: "success",
    invitation: {
      id: regenerated.invitationId,
      email: regenerated.email,
      role: regenerated.role,
      expiresAt: new Date(regenerated.expiresAt).toISOString(),
    },
    link: invitationLink(origin, regenerated.token),
    resent: true,
  };
}

const ACCEPTANCE_CONFLICT_STATES: Record<
  string,
  { code: AcceptInvitationActionErrorCode; notice: string }
> = {
  invitation_expired: {
    code: "expired",
    notice: "Invitations last seven days. Ask an administrator to resend it.",
  },
  invitation_revoked: {
    code: "revoked",
    notice:
      "The link no longer works. Ask an administrator for a new invitation.",
  },
  invitation_already_accepted: {
    code: "already-accepted",
    notice:
      "Each invitation can be used once. Sign in to open your organisation.",
  },
  membership_role_conflict: {
    code: "role-conflict",
    notice:
      "Your role cannot be changed by accepting an invitation. Ask an owner or admin to update your membership.",
  },
  membership_has_assigned_tickets: {
    code: "assigned-tickets",
    notice:
      "This membership still has assigned tickets. Ask an admin to unassign them before accepting this invitation.",
  },
};

function acceptErrorState(
  code: AcceptInvitationActionErrorCode,
  token: string,
  notice: string,
  signInHref?: string,
): AcceptInvitationActionState {
  return signInHref
    ? { status: "error", code, notice, token, signInHref }
    : { status: "error", code, notice, token };
}

export async function acceptInvitationAction(
  _prevState: AcceptInvitationActionState,
  formData: FormData,
): Promise<AcceptInvitationActionState> {
  const tokenValue = formData.get("token");
  const token = typeof tokenValue === "string" ? tokenValue : "";
  let accepted: Awaited<ReturnType<typeof acceptInvitation>>;

  try {
    const parsed = acceptInvitationInputSchema.safeParse({ token });
    if (!parsed.success) {
      return acceptErrorState(
        "validation",
        token,
        "This invitation link is not valid. Check the link and try again.",
      );
    }

    const user = await requireUser();
    await ensureProfile(user);

    accepted = await acceptInvitation(claimsForUser(user), parsed.data.token);
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      // The token stays in the returned state and never enters the sign-in URL.
      return acceptErrorState(
        "unauthenticated",
        token,
        SESSION_EXPIRED_NOTICE,
        SIGN_IN_HREF,
      );
    }

    if (error instanceof ConflictError) {
      const mapped = ACCEPTANCE_CONFLICT_STATES[error.message];
      if (mapped) {
        return acceptErrorState(mapped.code, token, mapped.notice);
      }

      return acceptErrorState(
        "unknown",
        token,
        "The invitation could not be accepted. Nothing was changed. Try again.",
      );
    }

    if (error instanceof ForbiddenError) {
      return acceptErrorState(
        "forbidden",
        token,
        "This invitation cannot be accepted with this account. Use the invited account.",
      );
    }

    if (error instanceof NotFoundError) {
      return acceptErrorState(
        "not-found",
        token,
        "This invitation link is not valid. Check the link, or ask the person who invited you for a new one.",
      );
    }

    if (error instanceof ValidationError) {
      return acceptErrorState("validation", token, error.message);
    }

    return acceptErrorState(
      "unknown",
      token,
      "The invitation could not be accepted. Nothing was changed. Try again.",
    );
  }

  revalidatePath(`/o/${accepted.organizationSlug}/tickets`, "page");
  redirect(`/o/${accepted.organizationSlug}/tickets?joined=1`);
}
