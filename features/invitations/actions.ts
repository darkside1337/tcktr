"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ensureProfile } from "@/lib/auth/ensure-profile";
import { SESSION_EXPIRED_LOGIN_HREF } from "@/lib/auth/session-expired-login";
import { requireUser } from "@/lib/auth/server";
import type { VerifiedClaims } from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ProfileDeletedError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { retryAfterMinutes } from "@/lib/rate-limit";
import { errorCodeOrFallback } from "@/lib/i18n/error-message";
import type { MessageTranslator } from "@/lib/i18n/error-message";
import { getActionTranslator } from "@/lib/i18n/server";
import type { AcceptanceOutcomeCode } from "./domain/invitation";
import {
  INVITATIONS_MESSAGE_KEYS,
  isAcceptanceConflictCode,
  resolveInvitationsMessage,
  type AcceptanceConflictCode,
  type InvitationsErrorCode,
} from "./messages";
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
  resolveFieldErrors,
  revokeInvitationInputSchema,
  type InvitationFieldErrorCodes,
  type InvitationFieldErrors,
  type InvitationRole,
} from "./schemas";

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
  | AcceptanceOutcomeCode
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
  notice: InvitationsErrorCode;
  fieldErrorCodes?: InvitationFieldErrorCodes;
};

type InvitationErrorCopy<ConflictCode extends string> = {
  unauthenticated: InvitationsErrorCode;
  conflict: (error: ConflictError) => InvitationErrorMapping<ConflictCode>;
  forbidden: InvitationsErrorCode;
  notFound: InvitationsErrorCode;
  unknown: InvitationsErrorCode;
};

// One bridge from a thrown application error to a returned state. The
// instanceof precedence is the same for every invitation action; only the
// message codes differ. Copy is always resolved through the catalog map.
function mapInvitationError<ConflictCode extends string>(
  t: MessageTranslator,
  error: unknown,
  copy: InvitationErrorCopy<ConflictCode>,
): {
  code:
    | ConflictCode
    | "validation"
    | "forbidden"
    | "not-found"
    | "unauthenticated"
    | "unknown";
  notice: string;
  fieldErrors?: InvitationFieldErrors;
} {
  if (error instanceof UnauthenticatedError) {
    return {
      code: "unauthenticated",
      notice: resolveInvitationsMessage(t, copy.unauthenticated),
    };
  }

  if (error instanceof ConflictError) {
    const mapped = copy.conflict(error);
    return {
      code: mapped.code,
      notice: resolveInvitationsMessage(t, mapped.notice),
      ...(mapped.fieldErrorCodes
        ? { fieldErrors: resolveFieldErrors(t, mapped.fieldErrorCodes) }
        : {}),
    };
  }

  if (error instanceof ForbiddenError) {
    return {
      code: "forbidden",
      notice: resolveInvitationsMessage(t, copy.forbidden),
    };
  }

  if (error instanceof NotFoundError) {
    return {
      code: "not-found",
      notice: resolveInvitationsMessage(t, copy.notFound),
    };
  }

  if (error instanceof ValidationError) {
    const code = errorCodeOrFallback(
      error,
      INVITATIONS_MESSAGE_KEYS,
      "invalidInvitation",
    );
    return {
      code: "validation",
      notice: resolveInvitationsMessage(t, code),
    };
  }

  return {
    code: "unknown",
    notice: resolveInvitationsMessage(t, copy.unknown),
  };
}

function invitationRateLimitNotice(
  t: MessageTranslator,
  error: RateLimitError,
): string {
  return resolveInvitationsMessage(t, "rateLimit", {
    minutes: retryAfterMinutes(error.retryAfterSeconds),
  });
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
  const t = await getActionTranslator();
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
      const fieldErrorCodes = parsed.success
        ? {}
        : fieldErrorsFromIssues(parsed.error.issues);

      return createErrorState(
        "validation",
        values,
        resolveInvitationsMessage(t, "summary"),
        resolveFieldErrors(t, fieldErrorCodes),
      );
    }

    const user = await requireUser();

    origin = appOrigin();
    if (origin === null) {
      return createErrorState(
        "unknown",
        values,
        resolveInvitationsMessage(t, "appUrlMissing"),
      );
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
        invitationRateLimitNotice(t, error),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.invitations.create.failed", error, {
        action: "createInvitationAction",
      });
    }

    const mapped = mapInvitationError(t, error, {
      unauthenticated: "sessionExpired",
      conflict: (conflict): InvitationErrorMapping<"conflict"> =>
        conflict.code === "email_pending"
          ? {
              code: "conflict",
              notice: "emailPending",
              fieldErrorCodes: { email: "emailPending" },
            }
          : {
              code: "conflict",
              notice: "resendConflict",
            },
      forbidden: "adminOnly",
      notFound: "organizationNotFound",
      unknown: "createUnknown",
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
  const t = await getActionTranslator();
  const values = readRegenerateValues(formData);
  let regenerated: Awaited<ReturnType<typeof regenerateInvitation>>;
  let origin: string | null;

  try {
    const parsed = regenerateInvitationInputSchema.safeParse(values);
    if (!parsed.success) {
      return regenerateErrorState(
        "validation",
        values,
        resolveInvitationsMessage(t, "invitationNotFound"),
      );
    }

    const user = await requireUser();

    origin = appOrigin();
    if (origin === null) {
      return regenerateErrorState(
        "unknown",
        values,
        resolveInvitationsMessage(t, "appUrlMissing"),
      );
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
        invitationRateLimitNotice(t, error),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.invitations.regenerate.failed", error, {
        action: "regenerateInvitationAction",
      });
    }

    const mapped = mapInvitationError(t, error, {
      unauthenticated: "sessionExpired",
      conflict: (conflict): InvitationErrorMapping<"conflict"> => ({
        code: "conflict",
        notice:
          conflict.code === "email_pending" ? "emailPending" : "resendConflict",
      }),
      forbidden: "adminOnly",
      notFound: "invitationGone",
      unknown: "regenerateUnknown",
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
  const t = await getActionTranslator();
  const values = readRevokeValues(formData);
  let revoked: Awaited<ReturnType<typeof revokeInvitation>>;

  try {
    const parsed = revokeInvitationInputSchema.safeParse(values);
    if (!parsed.success) {
      return revokeErrorState(
        "validation",
        values,
        resolveInvitationsMessage(t, "invitationNotFound"),
      );
    }

    const user = await requireUser();
    revoked = await revokeInvitation(
      claimsForUser(user),
      parsed.data.organizationId,
      parsed.data.invitationId,
    );
  } catch (error) {
    if (!isCodedError(error)) {
      await logError("action.invitations.revoke.failed", error, {
        action: "revokeInvitationAction",
      });
    }

    const mapped = mapInvitationError(t, error, {
      unauthenticated: "sessionExpired",
      conflict: (): InvitationErrorMapping<"conflict"> => ({
        code: "conflict",
        notice: "revokeConflict",
      }),
      forbidden: "adminOnly",
      notFound: "invitationGone",
      unknown: "revokeUnknown",
    });
    return revokeErrorState(mapped.code, values, mapped.notice);
  }

  revalidatePath(INVITATIONS_PATH, "page");
  return { status: "success", email: revoked.email };
}

// P-3 conflict tokens are typed codes now; each maps to the action's existing
// outcome code and the catalog body it already rendered.
const ACCEPTANCE_CONFLICT_COPY: Record<
  AcceptanceConflictCode,
  { code: AcceptInvitationActionErrorCode; notice: InvitationsErrorCode }
> = {
  invitation_expired: { code: "expired", notice: "acceptanceExpiredBody" },
  invitation_revoked: { code: "revoked", notice: "acceptanceRevokedBody" },
  invitation_already_accepted: {
    code: "already-accepted",
    notice: "acceptanceAlreadyAcceptedBody",
  },
  membership_role_conflict: {
    code: "role-conflict",
    notice: "acceptanceRoleConflictBody",
  },
  membership_has_assigned_tickets: {
    code: "assigned-tickets",
    notice: "acceptanceAssignedTicketsBody",
  },
};

function acceptanceConflictCopy(code: string): {
  code: AcceptInvitationActionErrorCode;
  notice: InvitationsErrorCode;
} {
  return isAcceptanceConflictCode(code)
    ? ACCEPTANCE_CONFLICT_COPY[code]
    : { code: "unknown", notice: "acceptUnknown" };
}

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
  const t = await getActionTranslator();
  const tokenValue = formData.get("token");
  const token = typeof tokenValue === "string" ? tokenValue : "";
  let accepted: Awaited<ReturnType<typeof acceptInvitation>>;

  try {
    const parsed = acceptInvitationInputSchema.safeParse({ token });
    if (!parsed.success) {
      return acceptErrorState(
        "validation",
        token,
        resolveInvitationsMessage(t, "invalidLink"),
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
      redirect(SESSION_EXPIRED_LOGIN_HREF);
    }

    if (error instanceof ProfileDeletedError) {
      return acceptErrorState(
        "profile-deleted",
        token,
        resolveInvitationsMessage(t, "profileDeleted"),
      );
    }

    if (!isCodedError(error)) {
      await logError("action.invitations.accept.failed", error, {
        action: "acceptInvitationAction",
      });
    }

    const mapped = mapInvitationError(t, error, {
      unauthenticated: "sessionExpired",
      conflict: (
        conflict,
      ): InvitationErrorMapping<AcceptInvitationActionErrorCode> =>
        acceptanceConflictCopy(conflict.code),
      forbidden: "forbiddenAccept",
      notFound: "notFoundAccept",
      unknown: "acceptUnknown",
    });

    return acceptErrorState(mapped.code, token, mapped.notice);
  }

  revalidatePath(`/o/${accepted.organizationSlug}/tickets`, "page");
  redirect(`/o/${accepted.organizationSlug}/tickets?joined=1`);
}
