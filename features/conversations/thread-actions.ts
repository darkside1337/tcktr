"use server";

import {
  assertDemoOrganizationSlug,
  requireDemoActionSession,
  requireRealActionSession,
} from "@/lib/auth/action-session";
import {
  UnauthenticatedError,
  ForbiddenError,
  isCodedError,
} from "@/lib/observability/errors";
import { logError } from "@/lib/observability/logger";
import { isStaffRole } from "@/lib/permissions/roles";
import { getActionTranslator } from "@/lib/i18n/server";
import { resolveOrganizationForClaims } from "@/lib/tenant/resolve-organization";
import { decodeMessageCursor } from "./cursor";
import {
  listPublicMessages,
  listThreadMessages,
  type PublicMessage,
  type ThreadMessage,
} from "./queries";
import { conversationMessage } from "./messages";
import {
  loadEarlierRepliesInputSchema,
  type LoadEarlierRepliesInput,
} from "./schemas";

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
async function loadEarlierForMode(
  mode: "real" | "demo",
  input: LoadEarlierRepliesInput,
): Promise<LoadEarlierRepliesResult> {
  const t = await getActionTranslator();
  const parsed = loadEarlierRepliesInputSchema.safeParse(input);
  if (!parsed.success) {
    return failure("validation", conversationMessage(t, "thread_validation"));
  }
  const before = decodeMessageCursor(parsed.data.cursor);
  if (!before) {
    return failure("validation", conversationMessage(t, "thread_validation"));
  }

  try {
    const session =
      mode === "demo"
        ? await requireDemoActionSession()
        : await requireRealActionSession();
    if (session.mode === "demo") {
      assertDemoOrganizationSlug(session, parsed.data.orgSlug);
    }
    const claims = session.claims;
    // The client never supplies the organisation id; the slug is resolved
    // again under the caller's claims.
    const organization = await resolveOrganizationForClaims(
      claims,
      parsed.data.orgSlug,
    );
    if (
      !organization ||
      organization.membership.status !== "active" ||
      (session.mode === "demo" &&
        organization.organization.id !== session.organizationId)
    ) {
      return failure("forbidden", conversationMessage(t, "thread_forbidden"));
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
      return failure("forbidden", conversationMessage(t, "thread_forbidden"));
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
      return failure(
        "unauthenticated",
        conversationMessage(t, "session_expired"),
      );
    }
    if (error instanceof ForbiddenError) {
      return failure("forbidden", conversationMessage(t, "thread_forbidden"));
    }
    if (!isCodedError(error)) {
      await logError("action.conversations.load_earlier.failed", error, {
        action:
          mode === "demo"
            ? "demoLoadEarlierRepliesAction"
            : "loadEarlierRepliesAction",
      });
    }
    return failure("unknown", conversationMessage(t, "thread_failure"));
  }
}

export async function loadEarlierRepliesAction(
  input: LoadEarlierRepliesInput,
): Promise<LoadEarlierRepliesResult> {
  return loadEarlierForMode("real", input);
}

export async function demoLoadEarlierRepliesAction(
  input: LoadEarlierRepliesInput,
): Promise<LoadEarlierRepliesResult> {
  return loadEarlierForMode("demo", input);
}
