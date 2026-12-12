import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "../../lib/observability/errors";
import { generateInvitationToken, hashInvitationToken } from "./domain/token";
import {
  acceptInvitationInputSchema,
  createInvitationInputSchema,
  organizationIdSchema,
  regenerateInvitationInputSchema,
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
  const rows = await tx.execute<{ allowed: boolean }>(
    sql`select private.is_active_admin_or_owner(${organizationId}) as allowed`,
    "objects",
  );
  if (!rows[0]?.allowed) {
    throw new ForbiddenError();
  }
}

function mapWriteFailure(error: unknown): never {
  const failure = postgresFailure(error);

  // The partial one-pending-per-email index is the backstop for a concurrent
  // create or regenerate; both are the email field's conflict.
  if (failure.code === "23505") {
    throw new ConflictError("email");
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

  const target = organizationIdSchema.safeParse(organizationId);
  if (!target.success) {
    throw new ValidationError(
      target.error.issues[0]?.message ?? "Invalid organisation",
    );
  }

  const parsed = createInvitationInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid invitation",
    );
  }

  const token = generateInvitationToken();
  const tokenHash = hashInvitationToken(token);

  try {
    return await withUserTransaction(verifiedClaims, async (tx) => {
      const userId = await currentUserId(tx);
      await requireAdministrator(tx, target.data);

      const organizations = await tx.execute<{ id: string }>(
        sql`select id from public.organizations where id = ${target.data}`,
        "objects",
      );
      if (!organizations[0]) {
        throw new NotFoundError();
      }

      const pending = await tx.execute<{ id: string }>(
        sql`select id from public.invitations
             where organization_id = ${target.data}
               and email = ${parsed.data.email}
               and accepted_at is null
               and revoked_at is null
             limit 1`,
        "objects",
      );
      if (pending[0]) {
        throw new ConflictError("email");
      }

      const inserted = await tx.execute<{
        id: string;
        expires_at: Date | string;
      }>(
        sql`insert into public.invitations
              (organization_id, email, role, token_hash, invited_by)
            values (
              ${target.data},
              ${parsed.data.email},
              ${parsed.data.role},
              ${tokenHash},
              ${userId}
            )
            returning id, expires_at`,
        "objects",
      );
      const row = inserted[0];
      if (!row) {
        throw new Error("invitation insert returned no row");
      }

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
          ${target.data},
          ${userId},
          'user',
          'invitation',
          ${row.id},
          'invitation.created',
          jsonb_build_object(
            'email', ${parsed.data.email}::text,
            'role', ${parsed.data.role}::text
          )
        )
      `);

      return {
        invitationId: row.id,
        email: parsed.data.email,
        role: parsed.data.role,
        expiresAt: new Date(row.expires_at),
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

  const target = regenerateInvitationInputSchema.safeParse({
    organizationId,
    invitationId,
  });
  if (!target.success) {
    throw new ValidationError(
      target.error.issues[0]?.message ?? "Invalid invitation",
    );
  }

  const token = generateInvitationToken();
  const tokenHash = hashInvitationToken(token);

  try {
    return await withUserTransaction(verifiedClaims, async (tx) => {
      const userId = await currentUserId(tx);
      await requireAdministrator(tx, target.data.organizationId);

      const existing = await tx.execute<{
        id: string;
        email: string;
        role: string;
        accepted_at: Date | null;
        revoked_at: Date | null;
      }>(
        sql`select id, email, role, accepted_at, revoked_at
              from public.invitations
             where id = ${target.data.invitationId}
               and organization_id = ${target.data.organizationId}
             for update`,
        "objects",
      );
      const previous = existing[0];
      if (!previous) {
        throw new NotFoundError();
      }
      if (previous.accepted_at !== null || previous.revoked_at !== null) {
        throw new ConflictError("invitation");
      }

      await tx.execute(
        sql`update public.invitations
               set revoked_at = now()
             where id = ${previous.id}`,
      );

      const inserted = await tx.execute<{
        id: string;
        expires_at: Date | string;
      }>(
        sql`insert into public.invitations
              (organization_id, email, role, token_hash, invited_by)
            values (
              ${target.data.organizationId},
              ${previous.email},
              ${previous.role},
              ${tokenHash},
              ${userId}
            )
            returning id, expires_at`,
        "objects",
      );
      const row = inserted[0];
      if (!row) {
        throw new Error("invitation insert returned no row");
      }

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
          ${target.data.organizationId},
          ${userId},
          'user',
          'invitation',
          ${row.id},
          'invitation.regenerated',
          jsonb_build_object(
            'email', ${previous.email}::text,
            'role', ${previous.role}::text,
            'previousInvitationId', ${previous.id}::text
          )
        )
      `);

      return {
        invitationId: row.id,
        previousInvitationId: previous.id,
        email: previous.email,
        role: previous.role as InvitationRole,
        expiresAt: new Date(row.expires_at),
        token,
      };
    });
  } catch (error) {
    mapWriteFailure(error);
  }
}

type AcceptRow = {
  organization_id: string;
  organization_slug: string;
  organization_name: string;
  role: string;
  membership_id: string;
  reactivated: boolean;
};

const ACCEPTANCE_CONFLICTS = [
  "invitation_expired",
  "invitation_revoked",
  "invitation_already_accepted",
  "membership_role_conflict",
  "membership_has_assigned_tickets",
] as const;

function mapAcceptanceConflict(message: string): never {
  const conflict = ACCEPTANCE_CONFLICTS.find((name) => message.includes(name));

  if (conflict) {
    throw new ConflictError(conflict);
  }

  throw new ConflictError("invitation");
}

export async function acceptInvitation(
  verifiedClaims: VerifiedClaims | null,
  token: AcceptInvitationInput["token"],
): Promise<AcceptedInvitation> {
  if (!verifiedClaims) {
    throw new UnauthenticatedError();
  }

  const parsed = acceptInvitationInputSchema.safeParse({ token });
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid invitation link",
    );
  }

  const tokenHash = hashInvitationToken(parsed.data.token);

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
        throw new ForbiddenError();
      case "28000":
        throw new UnauthenticatedError();
      case "23514":
        mapAcceptanceConflict(failure.message);
    }

    throw error;
  }
}
