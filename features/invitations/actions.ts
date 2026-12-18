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
  ProfileDeletedError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import { formatRetryAfterMinutes } from "../../lib/rate-limit";
import {
  ACCEPTANCE_OUTCOMES,
  type AcceptanceOutcomeCode,
} from "./domain/invitation";
import {
  acceptInvitation,
  createInvitation,
  regenerateInvitation,
  revokeInvitation,
} from "./mutations";
import {
  acceptInvitationInputSchema,
  createInvitationInputSchema,
  fieldErrorsFromIssues,
  organizationIdSchema,
  regenerateInvitationInputSchema,
  revokeInvitationInputSchema,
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
const EMAIL_PENDING_NOTICE =
  "That address already has a pending invitation. Resend it instead.";
const INVITATION_RESEND_CONFLICT_NOTICE =
  "That invitation can no longer be resent. Reload the page and try again.";
const INVITATION_ADMIN_NOTICE =
  "Only owners and admins can manage invitations.";
const ACCEPT_UNKNOWN_NOTICE =
  "The invitation could not be accepted. Nothing was changed. Try again.";
const REVOKE_UNKNOWN_NOTICE =
  "The invitation could not be revoked. Nothing was changed. Try again.";
const REVOKE_CONFLICT_NOTICE =
  "That invitation can no longer be revoked. Reload the page and try again.";
const SIGN_IN_HREF = "/login?reason=session-expired";
const INVITATIONS_PATH = "/o/[orgSlug]/invitations";

export type InvitationFormValues = {
  organizationId: string;
  email: string;
  role: string;
};

export type InvitationActionErrorCode =
  | "validation"
  | "conflict"
  | "forbidden"
  | "not-found"
  | "unauthenticated"
  | "rate-limit"
  | "unknown";

export type CreateInvitationActionErrorCode = InvitationActionErrorCode;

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

export type RegenerateInvitationActionErrorCode = InvitationActionErrorCode;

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

export type RevokeInvitationActionState =
  | { status: "idle" }
  | { status: "success"; email: string }
  | {
      status: "error";
      code:
        | "validation"
        | "unauthenticated"
        | "forbidden"
        | "not-found"
        | "conflict"
        | "unknown";
      notice: string;
      values: { organizationId: string; invitationId: string };
    };

export type AcceptInvitationActionErrorCode =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "profile-deleted"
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

type InvitationErrorMapping<Code extends string> = {
  code: Code;
  notice: string;
  fieldErrors?: InvitationFieldErrors;
};

type InvitationErrorCopy<ConflictCode extends string> = {
  unauthenticated: string;
  conflict: (error: ConflictError) => InvitationErrorMapping<ConflictCode>;
  forbidden: string;
  notFound: string;
  unknown: string;
};

// One bridge from a thrown application error to a returned state. The
// instanceof precedence is the same for every invitation action; only the
// copy differs.
function mapInvitationError<ConflictCode extends string>(
  error: unknown,
  copy: InvitationErrorCopy<ConflictCode>,
): InvitationErrorMapping<
  | ConflictCode
  | "validation"
  | "forbidden"
  | "not-found"
  | "unauthenticated"
  | "unknown"
> {
  if (error instanceof UnauthenticatedError) {
    return { code: "unauthenticated", notice: copy.unauthenticated };
  }

  if (error instanceof ConflictError) {
    return copy.conflict(error);
  }

  if (error instanceof ForbiddenError) {
    return { code: "forbidden", notice: copy.forbidden };
  }

  if (error instanceof NotFoundError) {
    return { code: "not-found", notice: copy.notFound };
  }

  if (error instanceof ValidationError) {
    return { code: "validation", notice: error.message };
  }

  return { code: "unknown", notice: copy.unknown };
}

function invitationRateLimitNotice(error: RateLimitError): string {
  return `You've reached the invitation limit. Try again in ${formatRetryAfterMinutes(error.retryAfterSeconds)}.`;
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
    if (error instanceof RateLimitError) {
      return createErrorState(
        "rate-limit",
        values,
        invitationRateLimitNotice(error),
      );
    }

    const mapped = mapInvitationError(error, {
      unauthenticated: SESSION_EXPIRED_NOTICE,
      conflict: (conflict) =>
        conflict.message === "email"
          ? {
              code: "conflict",
              notice: EMAIL_PENDING_NOTICE,
              fieldErrors: { email: EMAIL_PENDING_NOTICE },
            }
          : {
              code: "conflict",
              notice: INVITATION_RESEND_CONFLICT_NOTICE,
            },
      forbidden: INVITATION_ADMIN_NOTICE,
      notFound:
        "That organisation could not be identified. Reload the page and try again.",
      unknown: CREATE_UNKNOWN_NOTICE,
    });

    return createErrorState(
      mapped.code,
      values,
      mapped.notice,
      mapped.fieldErrors,
    );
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
    if (error instanceof RateLimitError) {
      return regenerateErrorState(
        "rate-limit",
        values,
        invitationRateLimitNotice(error),
      );
    }

    const mapped = mapInvitationError(error, {
      unauthenticated: SESSION_EXPIRED_NOTICE,
      conflict: (conflict) => ({
        code: "conflict",
        notice:
          conflict.message === "email"
            ? EMAIL_PENDING_NOTICE
            : INVITATION_RESEND_CONFLICT_NOTICE,
      }),
      forbidden: INVITATION_ADMIN_NOTICE,
      notFound:
        "That invitation no longer exists. Reload the page and try again.",
      unknown: REGENERATE_UNKNOWN_NOTICE,
    });

    return regenerateErrorState(mapped.code, values, mapped.notice);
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

function readRevokeValues(formData: FormData): {
  organizationId: string;
  invitationId: string;
} {
  const organizationId = formData.get("organizationId");
  const invitationId = formData.get("invitationId");

  return {
    organizationId: typeof organizationId === "string" ? organizationId : "",
    invitationId: typeof invitationId === "string" ? invitationId : "",
  };
}

function revokeErrorState(
  code:
    | "validation"
    | "unauthenticated"
    | "forbidden"
    | "not-found"
    | "conflict"
    | "unknown",
  values: { organizationId: string; invitationId: string },
  notice: string,
): RevokeInvitationActionState {
  return { status: "error", code, notice, values };
}

export async function revokeInvitationAction(
  _prevState: RevokeInvitationActionState,
  formData: FormData,
): Promise<RevokeInvitationActionState> {
  const values = readRevokeValues(formData);
  let revoked: Awaited<ReturnType<typeof revokeInvitation>>;

  try {
    const parsed = revokeInvitationInputSchema.safeParse(values);
    if (!parsed.success) {
      return revokeErrorState(
        "validation",
        values,
        "That invitation could not be identified. Reload the page and try again.",
      );
    }

    const user = await requireUser();
    revoked = await revokeInvitation(
      claimsForUser(user),
      parsed.data.organizationId,
      parsed.data.invitationId,
    );
  } catch (error) {
    const mapped = mapInvitationError(error, {
      unauthenticated: SESSION_EXPIRED_NOTICE,
      conflict: () => ({
        code: "conflict",
        notice: REVOKE_CONFLICT_NOTICE,
      }),
      forbidden: INVITATION_ADMIN_NOTICE,
      notFound:
        "That invitation no longer exists. Reload the page and try again.",
      unknown: REVOKE_UNKNOWN_NOTICE,
    });
    return revokeErrorState(mapped.code, values, mapped.notice);
  }

  revalidatePath(INVITATIONS_PATH, "page");
  return { status: "success", email: revoked.email };
}

const ACCEPTANCE_CONFLICT_STATES: Record<
  string,
  { code: AcceptInvitationActionErrorCode; notice: string }
> = Object.fromEntries(
  Object.entries(ACCEPTANCE_OUTCOMES).map(([code, outcome]) => [
    outcome.conflict,
    {
      code: code as AcceptanceOutcomeCode,
      notice: outcome.body,
    },
  ]),
);

function acceptErrorState(
  code: AcceptInvitationActionErrorCode,
  token: string,
  notice: string,
): AcceptInvitationActionState {
  return { status: "error", code, notice, token };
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
    // The token stays in the returned state and never enters the sign-in URL.
    // A missing session leaves this feature entirely, so the redirect happens
    // here, outside the try, where nothing can swallow it.
    if (error instanceof UnauthenticatedError) {
      redirect(SIGN_IN_HREF);
    }

    if (error instanceof ProfileDeletedError) {
      return acceptErrorState(
        "profile-deleted",
        token,
        "Account deletion is incomplete. Finish deleting your account before accepting an invitation.",
      );
    }

    const mapped = mapInvitationError(error, {
      unauthenticated: SESSION_EXPIRED_NOTICE,
      conflict: (conflict) => {
        const outcome = ACCEPTANCE_CONFLICT_STATES[conflict.message];
        return outcome
          ? { code: outcome.code, notice: outcome.notice }
          : { code: "unknown", notice: ACCEPT_UNKNOWN_NOTICE };
      },
      forbidden:
        "This invitation cannot be accepted with this account. Use the invited account.",
      notFound:
        "This invitation link is not valid. Check the link, or ask the person who invited you for a new one.",
      unknown: ACCEPT_UNKNOWN_NOTICE,
    });

    return acceptErrorState(mapped.code, token, mapped.notice);
  }

  revalidatePath(`/o/${accepted.organizationSlug}/tickets`, "page");
  redirect(`/o/${accepted.organizationSlug}/tickets?joined=1`);
}
