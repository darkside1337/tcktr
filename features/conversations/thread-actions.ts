"use server";

import { requireUser } from "../../lib/auth/server";
import {
  UnauthenticatedError,
  ForbiddenError,
} from "../../lib/observability/errors";
import { isStaffRole } from "../../lib/permissions/roles";
import { resolveOrganizationForClaims } from "../../lib/tenant/resolve-organization";
import { decodeMessageCursor } from "./cursor";
import {
  listPublicMessages,
  listThreadMessages,
  type PublicMessage,
  type ThreadMessage,
} from "./queries";
import {
  loadEarlierRepliesInputSchema,
  type LoadEarlierRepliesInput,
} from "./schemas";

const VALIDATION_NOTICE =
  "Earlier replies could not be loaded. Reload the thread and try again.";
const SESSION_EXPIRED_NOTICE =
  "Your session has expired. Sign in again and try again.";
const FORBIDDEN_NOTICE = "You do not have access to this conversation.";
const FAILURE_NOTICE = "Earlier replies could not be loaded. Try again.";

export type LoadEarlierRepliesResult =
  | {
      status: "ok";
      messages: PublicMessage[] | ThreadMessage[];
      hasMore: boolean;
      nextCursor: string | null;
    }
  | {
      status: "error";
      code: "validation" | "unauthenticated" | "forbidden" | "unknown";
      notice: string;
    };

function failure(
  code: Extract<LoadEarlierRepliesResult, { status: "error" }>["code"],
  notice: string,
): LoadEarlierRepliesResult {
  return { status: "error", code, notice };
}

// Read-only thread page load. Input is parsed before any session lookup; the
// client never supplies a role, limit, organization id or visibility.
export async function loadEarlierRepliesAction(
  input: LoadEarlierRepliesInput,
): Promise<LoadEarlierRepliesResult> {
  const parsed = loadEarlierRepliesInputSchema.safeParse(input);
  if (!parsed.success) {
    return failure("validation", VALIDATION_NOTICE);
  }
  const before = decodeMessageCursor(parsed.data.cursor);
  if (!before) {
    return failure("validation", VALIDATION_NOTICE);
  }

  try {
    const user = await requireUser();
    const claims = { sub: user.id, claims: { sub: user.id } };
    // The client never supplies the organisation id; the slug is resolved
    // again under the caller's claims.
    const organization = await resolveOrganizationForClaims(
      claims,
      parsed.data.orgSlug,
    );
    if (!organization || organization.membership.status !== "active") {
      return failure("forbidden", FORBIDDEN_NOTICE);
    }

    if (organization.membership.role === "customer") {
      const page = await listPublicMessages(
        claims,
        organization.organization.id,
        parsed.data.ticketId,
        { before },
      );
      return {
        status: "ok",
        messages: page.messages,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
      };
    }

    if (!isStaffRole(organization.membership.role)) {
      return failure("forbidden", FORBIDDEN_NOTICE);
    }

    const page = await listThreadMessages(
      claims,
      organization.organization.id,
      parsed.data.ticketId,
      { before },
    );
    return {
      status: "ok",
      messages: page.messages,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
    };
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return failure("unauthenticated", SESSION_EXPIRED_NOTICE);
    }
    if (error instanceof ForbiddenError) {
      return failure("forbidden", FORBIDDEN_NOTICE);
    }
    return failure("unknown", FAILURE_NOTICE);
  }
}
