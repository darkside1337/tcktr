import "server-only";
import { sql } from "drizzle-orm";
import type { ZodType } from "zod";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ProfileDeletedError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";
import {
  consumeRateLimit,
  INVITATION_CREATE_RATE_LIMIT,
} from "@/lib/rate-limit";
import { generateInvitationToken, hashInvitationToken } from "./domain/token";
import { ACCEPTANCE_CONFLICT_CODES } from "./messages";
import { isActiveAdministrator } from "./queries";
import {
  acceptInvitationInputSchema,
  createInvitationInputSchema,
  organizationIdSchema,
  regenerateInvitationInputSchema,
  revokeInvitationInputSchema,
  validationErrorCode,
  type AcceptInvitationInput,
  type CreateInvitationInput,
  type InvitationRole,
} from "./schemas";

export type CreatedInvitation = {
  invitationId: string;
  email: string;
  role: InvitationRole;
  expiresAt: Date;
  // Returned exactly once. Callers build the link and never log or store it.
  token: string;
};

export type RegeneratedInvitation = CreatedInvitation & {
  previousInvitationId: string;
};

export type AcceptedInvitation = {
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  role: InvitationRole;
  membershipId: string;
  reactivated: boolean;
};

export type RevokedInvitation = {
  invitationId: string;
  email: string;
  role: InvitationRole;
};

type PostgresFailure = { code?: string; message: string };

// Drizzle wraps driver failures, so the SQLSTATE and message live on the cause
// chain.
function postgresFailure(error: unknown): PostgresFailure {
  let current: unknown = error;
  let code: string | undefined;
  const messages: string[] = [];

  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (typeof current === "object" && current !== null) {
      const record = current as { code?: unknown; message?: unknown };
      if (code === undefined && typeof record.code === "string") {
        code = record.code;
      }
      if (typeof record.message === "string") {
        messages.push(record.message);
      }
      current = (current as Error).cause;
    } else {
      break;
    }
  }

  return { code, message: messages.join(" | ") };
}

async function currentUserId(tx: DbTransaction): Promise<string> {
  const rows = await tx.execute<{ id: string | null }>(
    sql`select private.current_user_id()::text as id`,
    "objects",
  );
  const id = rows[0]?.id;
  if (!id) {
    throw new UnauthenticatedError();
  }
  return id;
}

async function requireAdministrator(
  tx: DbTransaction,
  organizationId: string,
): Promise<void> {
  if (!(await isActiveAdministrator(tx, organizationId))) {
    throw new ForbiddenError();
  }
}

async function lockActorProfile(
  tx: DbTransaction,
  userId: string,
): Promise<void> {
  // Lock order: caller profile row first, then invitation/membership row locks.
  await tx.execute(
    sql`select 1 from public.profiles p
         where p.id = ${userId}::uuid
         for update`,
  );
}

function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ValidationError({
      code: validationErrorCode(parsed.error.issues),
    });
  }
  return parsed.data;
}

type InvitationInsertInput = {
  organizationId: string;
  email: string;
  role: InvitationRole;
  tokenHash: string;
  invitedBy: string;
};

async function insertInvitation(
  tx: DbTransaction,
  input: InvitationInsertInput,
): Promise<{ id: string; expiresAt: Date }> {
  const inserted = await tx.execute<{
    id: string;
    expires_at: Date | string;
  }>(
    sql`insert into public.invitations
          (organization_id, email, role, token_hash, invited_by)
        values (
          ${input.organizationId},
          ${input.email},
          ${input.role},
          ${input.tokenHash},
          ${input.invitedBy}
        )
        returning id, expires_at`,
    "objects",
  );
  const row = inserted[0];
  if (!row) {
    throw new Error("invitation insert returned no row");
  }
  return { id: row.id, expiresAt: new Date(row.expires_at) };
}

type InvitationAuditEvent = {
  organizationId: string;
  actorUserId: string;
  invitationId: string;
  eventType:
    "invitation.created" | "invitation.regenerated" | "invitation.revoked";
  payload: Record<string, string>;
};

async function recordInvitationAudit(
  tx: DbTransaction,
  event: InvitationAuditEvent,
): Promise<void> {
  const payload = Object.entries(event.payload).flatMap(([key, value]) => [
    sql`${key}::text`,
    sql`${value}::text`,
  ]);

  await tx.execute(sql`
    insert into public.audit_events (
      organization_id,
      actor_user_id,
      actor_type,
      entity_type,
      entity_id,
      event_type,
      payload
    )
    values (
      ${event.organizationId},
      ${event.actorUserId},
      'user',
      'invitation',
      ${event.invitationId},
      ${event.eventType},
      jsonb_build_object(${sql.join(payload, sql`, `)})
    )
  `);
}

function mapWriteFailure(error: unknown): never {
  const failure = postgresFailure(error);

  // The partial one-pending-per-email index is the backstop for a concurrent
  // create or regenerate; both are the email field's conflict.
  if (failure.code === "23505") {
    throw new ConflictError({ code: "email_pending" });
  }
  if (failure.code === "23503") {
    throw new NotFoundError();
  }

  throw error;
}

export async function createInvitation(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  input: CreateInvitationInput,
): Promise<CreatedInvitation> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const target = parseOrThrow(organizationIdSchema, organizationId);
  const parsed = parseOrThrow(createInvitationInputSchema, input);

  const token = generateInvitationToken();
  const tokenHash = hashInvitationToken(token);

  try {
    return await withUserTransaction(verifiedClaims, async (tx) => {
      const userId = await currentUserId(tx);
      await requireAdministrator(tx, target);
      await lockActorProfile(tx, userId);

      const organizations = await tx.execute<{ id: string }>(
        sql`select id from public.organizations where id = ${target}`,
        "objects",
      );
      if (!organizations[0]) {
        throw new NotFoundError();
      }

      const pending = await tx.execute<{ id: string }>(
        sql`select id from public.invitations
             where organization_id = ${target}
               and email = ${parsed.email}
               and accepted_at is null
               and revoked_at is null
             limit 1`,
        "objects",
      );
      if (pending[0]) {
        throw new ConflictError({ code: "email_pending" });
      }

      await consumeRateLimit(tx, INVITATION_CREATE_RATE_LIMIT);

      const row = await insertInvitation(tx, {
        organizationId: target,
        email: parsed.email,
        role: parsed.role,
        tokenHash,
        invitedBy: userId,
      });

      await recordInvitationAudit(tx, {
        organizationId: target,
        actorUserId: userId,
        invitationId: row.id,
        eventType: "invitation.created",
        payload: { email: parsed.email, role: parsed.role },
      });

      return {
        invitationId: row.id,
        email: parsed.email,
        role: parsed.role,
        expiresAt: row.expiresAt,
        token,
      };
    });
  } catch (error) {
    mapWriteFailure(error);
  }
}

export async function regenerateInvitation(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  invitationId: string,
): Promise<RegeneratedInvitation> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const target = parseOrThrow(regenerateInvitationInputSchema, {
    organizationId,
    invitationId,
  });

  const token = generateInvitationToken();
  const tokenHash = hashInvitationToken(token);

  try {
    return await withUserTransaction(verifiedClaims, async (tx) => {
      const userId = await currentUserId(tx);
      await requireAdministrator(tx, target.organizationId);
      await lockActorProfile(tx, userId);

      const existing = await tx.execute<{
        id: string;
        email: string;
        role: string;
        accepted_at: Date | null;
        revoked_at: Date | null;
      }>(
        sql`select id, email, role, accepted_at, revoked_at
              from public.invitations
             where id = ${target.invitationId}
               and organization_id = ${target.organizationId}
             for update`,
        "objects",
      );
      const previous = existing[0];
      if (!previous) {
        throw new NotFoundError();
      }
      if (previous.accepted_at !== null || previous.revoked_at !== null) {
        throw new ConflictError({ code: "invitation_conflict" });
      }

      await consumeRateLimit(tx, INVITATION_CREATE_RATE_LIMIT);

      await tx.execute(
        sql`update public.invitations
               set revoked_at = now()
             where id = ${previous.id}`,
      );

      const row = await insertInvitation(tx, {
        organizationId: target.organizationId,
        email: previous.email,
        role: previous.role as InvitationRole,
        tokenHash,
        invitedBy: userId,
      });

      await recordInvitationAudit(tx, {
        organizationId: target.organizationId,
        actorUserId: userId,
        invitationId: row.id,
        eventType: "invitation.regenerated",
        payload: {
          email: previous.email,
          role: previous.role,
          previousInvitationId: previous.id,
        },
      });

      return {
        invitationId: row.id,
        previousInvitationId: previous.id,
        email: previous.email,
        role: previous.role as InvitationRole,
        expiresAt: row.expiresAt,
        token,
      };
    });
  } catch (error) {
    mapWriteFailure(error);
  }
}

export async function revokeInvitation(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  invitationId: string,
): Promise<RevokedInvitation> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const target = parseOrThrow(revokeInvitationInputSchema, {
    organizationId,
    invitationId,
  });

  return withUserTransaction(verifiedClaims, async (tx) => {
    const userId = await currentUserId(tx);
    await requireAdministrator(tx, target.organizationId);
    await lockActorProfile(tx, userId);

    const existing = await tx.execute<{
      id: string;
      email: string;
      role: string;
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>(
      sql`select id, email, role, accepted_at, revoked_at
            from public.invitations
           where id = ${target.invitationId}::uuid
             and organization_id = ${target.organizationId}::uuid
           for update`,
      "objects",
    );
    const previous = existing[0];
    if (!previous) {
      throw new NotFoundError();
    }
    if (previous.accepted_at !== null || previous.revoked_at !== null) {
      throw new ConflictError({ code: "invitation_conflict" });
    }

    const updated = await tx.execute<{ id: string }>(
      sql`update public.invitations
             set revoked_at = now()
           where id = ${previous.id}::uuid
             and organization_id = ${target.organizationId}::uuid
             and accepted_at is null
             and revoked_at is null
           returning id`,
      "objects",
    );
    if (!updated[0]) {
      throw new ConflictError({ code: "invitation_conflict" });
    }

    await recordInvitationAudit(tx, {
      organizationId: target.organizationId,
      actorUserId: userId,
      invitationId: previous.id,
      eventType: "invitation.revoked",
      payload: { email: previous.email, role: previous.role },
    });

    return {
      invitationId: previous.id,
      email: previous.email,
      role: previous.role as InvitationRole,
    };
  });
}

type AcceptRow = {
  organization_id: string;
  organization_slug: string;
  organization_name: string;
  role: string;
  membership_id: string;
  reactivated: boolean;
};

// Postgres raises the acceptance conflict as a 23514 message; this is the one
// internal classification point that turns the driver text into a typed code.
function mapAcceptanceConflict(message: string): never {
  const conflict = ACCEPTANCE_CONFLICT_CODES.find((code) =>
    message.includes(code),
  );

  throw new ConflictError({ code: conflict ?? "invitation_conflict" });
}

export async function acceptInvitation(
  verifiedClaims: VerifiedClaims | null,
  token: AcceptInvitationInput["token"],
): Promise<AcceptedInvitation> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const parsed = parseOrThrow(acceptInvitationInputSchema, { token });

  const tokenHash = hashInvitationToken(parsed.token);

  try {
    const rows = await withUserTransaction(verifiedClaims, (tx) =>
      tx.execute<AcceptRow>(
        sql`select * from private.accept_invitation(${tokenHash})`,
        "objects",
      ),
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundError();
    }

    return {
      organizationId: row.organization_id,
      organizationSlug: row.organization_slug,
      organizationName: row.organization_name,
      role: row.role as InvitationRole,
      membershipId: row.membership_id,
      reactivated: row.reactivated,
    };
  } catch (error) {
    if (
      error instanceof ConflictError ||
      error instanceof ForbiddenError ||
      error instanceof NotFoundError ||
      error instanceof UnauthenticatedError
    ) {
      throw error;
    }

    const failure = postgresFailure(error);

    switch (failure.code) {
      case "P0002":
        throw new NotFoundError();
      case "42501":
        if (failure.message.includes("profile_deleted")) {
          throw new ProfileDeletedError();
        }
        throw new ForbiddenError();
      case "28000":
        throw new UnauthenticatedError();
      case "23514":
        mapAcceptanceConflict(failure.message);
    }

    throw error;
  }
}
