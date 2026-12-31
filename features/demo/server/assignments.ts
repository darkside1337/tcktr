import "server-only";
import { sql } from "drizzle-orm";
import { withUserTransaction } from "@/lib/db/with-user-transaction";
import type {
  DemoAssignmentState,
  DemoPersonaKey,
} from "@/features/demo/domain";

export type DemoSlotClaim = {
  assignmentId: string;
  tokenHash: string;
  createdAt: string;
};

export type DemoSeedActivation = {
  organizationId: string;
  organizationSlug: string;
  idleExpiresAt: string;
  expiresAt: string;
};

export type DemoResolvedAssignment = {
  assignmentId: string;
  organizationId: string;
  organizationSlug: string;
  personaUserIds: Readonly<Record<DemoPersonaKey, string>>;
  idleExpiresAt: string;
  expiresAt: string;
};

export type DemoRetiredAssignment = {
  assignmentId: string;
  state: DemoAssignmentState;
};

export type DemoPurgeSnapshot = {
  assignmentId: string;
  state: DemoAssignmentState;
  purgingStartedAt: string | null;
  organizationIds: string[];
  attachmentPaths: string[];
  avatarPaths: string[];
};

export type DemoPurgeDomainResult = {
  assignmentId: string;
  state: DemoAssignmentState;
  domainPurgedAt: string;
};

export type DemoPurgeCompletion = {
  assignmentId: string;
  state: DemoAssignmentState;
  purgedAt: string;
  organizationIds: string[];
  attachmentPaths: string[];
  avatarPaths: string[];
};

export type DemoPurgePreflightResult = {
  assignmentId: string;
  ok: boolean;
  state: DemoAssignmentState;
  failedChecks: string[];
  unexpected: Record<string, unknown>;
  personaUserIds: Record<DemoPersonaKey, string | null>;
  attachmentPaths: string[];
  avatarPaths: string[];
  checkedAt: string;
};

export type DemoStorageReconciliation = {
  assignmentId: string;
  state: DemoAssignmentState;
  storageReconciledAt: string | null;
  storageReconcileUntil: string | null;
};

export type DemoDueReason =
  "expired" | "purging" | "stale_provisioning" | "storage_reconciliation";

export type DemoDueAssignment = {
  assignmentId: string;
  state: DemoAssignmentState;
  reason: DemoDueReason;
  idleExpiresAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  purgingStartedAt: string | null;
};

type Timestamp = Date | string;

function iso(value: Timestamp): string {
  return new Date(value).toISOString();
}

function isoOrNull(value: Timestamp | null): string | null {
  return value === null ? null : iso(value);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export async function claimDemoSlot(input: {
  tokenHash: string;
  ipHash: string;
}): Promise<DemoSlotClaim> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      token_hash: string;
      created_at: Timestamp;
    }>(
      sql`select assignment_id, token_hash, created_at
            from private.demo_claim_slot(${input.tokenHash}, ${input.ipHash})`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_claim_slot returned no row");
  }
  return {
    assignmentId: row.assignment_id,
    tokenHash: row.token_hash,
    createdAt: iso(row.created_at),
  };
}

export async function registerDemoPersonaIdentity(input: {
  assignmentId: string;
  persona: DemoPersonaKey;
  userId: string;
}): Promise<void> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      persona: string;
      persona_user_id: string;
    }>(
      sql`select assignment_id, persona, persona_user_id
            from private.demo_register_persona_identity(
              ${input.assignmentId}::uuid,
              ${input.persona}::text,
              ${input.userId}::uuid
            )`,
      "objects",
    ),
  );
  if (!rows[0]) {
    throw new Error("demo_register_persona_identity returned no row");
  }
}

export async function seedAndActivateDemoAssignment(input: {
  assignmentId: string;
  personaUserIds: Readonly<Record<DemoPersonaKey, string>>;
}): Promise<DemoSeedActivation> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      organization_id: string;
      organization_slug: string;
      idle_expires_at: Timestamp;
      expires_at: Timestamp;
    }>(
      sql`select organization_id, organization_slug, idle_expires_at, expires_at
            from private.demo_seed_activate(
              ${input.assignmentId}::uuid,
              ${input.personaUserIds.customer}::uuid,
              ${input.personaUserIds.agent}::uuid,
              ${input.personaUserIds.owner}::uuid
            )`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_seed_activate returned no row");
  }
  return {
    organizationId: row.organization_id,
    organizationSlug: row.organization_slug,
    idleExpiresAt: iso(row.idle_expires_at),
    expiresAt: iso(row.expires_at),
  };
}

export async function getDemoIdentityForUser(userId: string): Promise<{
  status: string;
  assignmentId: string | null;
  organizationId: string | null;
  organizationSlug: string | null;
  persona: string | null;
  assignmentState: string | null;
  idleExpiresAt: string | null;
  expiresAt: string | null;
} | null> {
  const rows = await withUserTransaction(
    { sub: userId, claims: { sub: userId, role: "authenticated" } },
    (tx) =>
      tx.execute<{
        status: string;
        assignment_id: string | null;
        organization_id: string | null;
        organization_slug: string | null;
        persona: string | null;
        assignment_state: string | null;
        idle_expires_at: Timestamp | null;
        expires_at: Timestamp | null;
      }>(
        sql`select status, assignment_id, organization_id, organization_slug,
                   persona, assignment_state, idle_expires_at, expires_at
              from private.demo_current_identity()`,
        "objects",
      ),
  );
  const row = rows[0];
  if (!row) return null;
  return {
    status: row.status,
    assignmentId: row.assignment_id,
    organizationId: row.organization_id,
    organizationSlug: row.organization_slug,
    persona: row.persona,
    assignmentState: row.assignment_state,
    idleExpiresAt: isoOrNull(row.idle_expires_at),
    expiresAt: isoOrNull(row.expires_at),
  };
}

export async function verifyActiveDemoPersona(input: {
  assignmentId: string;
  organizationId: string;
  persona: DemoPersonaKey;
  userId: string;
}): Promise<boolean> {
  const identity = await getDemoIdentityForUser(input.userId);
  return (
    identity !== null &&
    identity.status === "active_demo" &&
    identity.assignmentId === input.assignmentId &&
    identity.organizationId === input.organizationId &&
    identity.persona === input.persona
  );
}

export async function resolveDemoAssignment(input: {
  tokenHash: string;
  touch?: boolean;
}): Promise<DemoResolvedAssignment | null> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      organization_id: string;
      organization_slug: string;
      customer_user_id: string;
      agent_user_id: string;
      owner_user_id: string;
      idle_expires_at: Timestamp;
      expires_at: Timestamp;
    }>(
      sql`select assignment_id, organization_id, organization_slug,
                 customer_user_id, agent_user_id, owner_user_id,
                 idle_expires_at, expires_at
            from private.demo_resolve_assignment(
              ${input.tokenHash},
              ${input.touch === true}
            )`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    assignmentId: row.assignment_id,
    organizationId: row.organization_id,
    organizationSlug: row.organization_slug,
    personaUserIds: {
      customer: row.customer_user_id,
      agent: row.agent_user_id,
      owner: row.owner_user_id,
    },
    idleExpiresAt: iso(row.idle_expires_at),
    expiresAt: iso(row.expires_at),
  };
}

export async function touchDemoAssignment(
  tokenHash: string,
): Promise<DemoResolvedAssignment | null> {
  return resolveDemoAssignment({ tokenHash, touch: true });
}

export async function retireDemoAssignment(
  tokenHash: string,
): Promise<DemoRetiredAssignment | null> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{ assignment_id: string; state: DemoAssignmentState }>(
      sql`select assignment_id, state
            from private.demo_retire_assignment(${tokenHash})`,
      "objects",
    ),
  );
  const row = rows[0];
  return row ? { assignmentId: row.assignment_id, state: row.state } : null;
}

export async function beginDemoPurge(
  assignmentId: string,
): Promise<DemoPurgeSnapshot> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      state: DemoAssignmentState;
      purging_started_at: Timestamp | null;
      organization_ids: unknown;
      attachment_paths: unknown;
      avatar_paths: unknown;
    }>(
      sql`select assignment_id, state, purging_started_at,
                 organization_ids, attachment_paths, avatar_paths
            from private.demo_begin_purge(${assignmentId}::uuid)`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_begin_purge returned no row");
  }
  return {
    assignmentId: row.assignment_id,
    state: row.state,
    purgingStartedAt: isoOrNull(row.purging_started_at),
    organizationIds: stringArray(row.organization_ids),
    attachmentPaths: stringArray(row.attachment_paths),
    avatarPaths: stringArray(row.avatar_paths),
  };
}

export async function runDemoPurgePreflight(
  assignmentId: string,
): Promise<DemoPurgePreflightResult> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      ok: boolean;
      state: DemoAssignmentState;
      failed_checks: unknown;
      unexpected: unknown;
      personas: unknown;
      attachment_paths: unknown;
      avatar_paths: unknown;
      checked_at: Timestamp;
    }>(
      sql`select assignment_id, ok, state, failed_checks, unexpected,
                 personas, attachment_paths, avatar_paths, checked_at
            from private.demo_purge_preflight(${assignmentId}::uuid)`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_purge_preflight returned no row");
  }
  const personaRecord =
    typeof row.personas === "object" && row.personas !== null
      ? (row.personas as Record<string, unknown>)
      : {};
  const unexpectedRecord =
    typeof row.unexpected === "object" && row.unexpected !== null
      ? (row.unexpected as Record<string, unknown>)
      : {};
  return {
    assignmentId: row.assignment_id,
    ok: row.ok,
    state: row.state,
    failedChecks: stringArray(row.failed_checks),
    unexpected: unexpectedRecord,
    personaUserIds: {
      customer: nullableString(personaRecord.customer),
      agent: nullableString(personaRecord.agent),
      owner: nullableString(personaRecord.owner),
    },
    attachmentPaths: stringArray(row.attachment_paths),
    avatarPaths: stringArray(row.avatar_paths),
    checkedAt: iso(row.checked_at),
  };
}

export async function finishDemoStorageReconciliation(
  assignmentId: string,
): Promise<DemoStorageReconciliation> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      state: DemoAssignmentState;
      storage_reconciled_at: Timestamp | null;
      storage_reconcile_until: Timestamp | null;
    }>(
      sql`select assignment_id, state, storage_reconciled_at, storage_reconcile_until
            from private.demo_finish_storage_reconciliation(${assignmentId}::uuid)`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_finish_storage_reconciliation returned no row");
  }
  return {
    assignmentId: row.assignment_id,
    state: row.state,
    storageReconciledAt: isoOrNull(row.storage_reconciled_at),
    storageReconcileUntil: isoOrNull(row.storage_reconcile_until),
  };
}

export async function purgeDemoDomain(
  assignmentId: string,
): Promise<DemoPurgeDomainResult> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      state: DemoAssignmentState;
      domain_purged_at: Timestamp;
    }>(
      sql`select assignment_id, state, domain_purged_at
            from private.demo_purge_domain(${assignmentId}::uuid)`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_purge_domain returned no row");
  }
  return {
    assignmentId: row.assignment_id,
    state: row.state,
    domainPurgedAt: iso(row.domain_purged_at),
  };
}

export async function completeDemoPurge(
  assignmentId: string,
): Promise<DemoPurgeCompletion> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      state: DemoAssignmentState;
      purged_at: Timestamp;
      organization_ids: unknown;
      attachment_paths: unknown;
      avatar_paths: unknown;
    }>(
      sql`select assignment_id, state, purged_at,
                 organization_ids, attachment_paths, avatar_paths
            from private.demo_complete_purge(${assignmentId}::uuid)`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row) {
    throw new Error("demo_complete_purge returned no row");
  }
  return {
    assignmentId: row.assignment_id,
    state: row.state,
    purgedAt: iso(row.purged_at),
    organizationIds: stringArray(row.organization_ids),
    attachmentPaths: stringArray(row.attachment_paths),
    avatarPaths: stringArray(row.avatar_paths),
  };
}

export async function listDueDemoAssignments(
  limit = 25,
): Promise<DemoDueAssignment[]> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{
      assignment_id: string;
      state: DemoAssignmentState;
      reason: DemoDueReason;
      idle_expires_at: Timestamp | null;
      expires_at: Timestamp | null;
      created_at: Timestamp;
      purging_started_at: Timestamp | null;
    }>(
      sql`select assignment_id, state, reason, idle_expires_at, expires_at,
                 created_at, purging_started_at
            from private.demo_list_due_assignments(${limit})`,
      "objects",
    ),
  );
  return rows.map((row) => ({
    assignmentId: row.assignment_id,
    state: row.state,
    reason: row.reason,
    idleExpiresAt: isoOrNull(row.idle_expires_at),
    expiresAt: isoOrNull(row.expires_at),
    createdAt: iso(row.created_at),
    purgingStartedAt: isoOrNull(row.purging_started_at),
  }));
}

export async function reapStaleDemoProvisioning(
  limit = 25,
): Promise<DemoRetiredAssignment[]> {
  const rows = await withUserTransaction(null, (tx) =>
    tx.execute<{ assignment_id: string; state: DemoAssignmentState }>(
      sql`select assignment_id, state
            from private.demo_reap_stale_provisioning(${limit})`,
      "objects",
    ),
  );
  return rows.map((row) => ({
    assignmentId: row.assignment_id,
    state: row.state,
  }));
}
