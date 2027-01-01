import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { DEMO_PERSONAS, type DemoPersonaKey } from "@/features/demo/domain";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/lib/observability/errors";

export const DEMO_IDENTITY_STATUSES = [
  "real",
  "active_demo",
  "provisioning_demo",
  "revoked_demo",
  "legacy_demo",
  "orphan_demo",
  "mismatch_demo",
] as const;

export type DemoIdentityStatus = (typeof DEMO_IDENTITY_STATUSES)[number];

export type DemoIdentity = {
  readonly status: DemoIdentityStatus;
  readonly assignmentId: string | null;
  readonly organizationId: string | null;
  readonly organizationSlug: string | null;
  readonly persona: DemoPersonaKey | null;
  readonly assignmentState: string | null;
  readonly idleExpiresAt: string | null;
  readonly expiresAt: string | null;
};

export type ActiveDemoIdentity = DemoIdentity & {
  status: "active_demo";
  assignmentId: string;
  organizationId: string;
  organizationSlug: string;
  persona: DemoPersonaKey;
};

type IdentityRow = {
  status: string;
  assignment_id: string | null;
  organization_id: string | null;
  organization_slug: string | null;
  persona: string | null;
  assignment_state: string | null;
  idle_expires_at: Date | string | null;
  expires_at: Date | string | null;
};

function isStatus(value: string): value is DemoIdentityStatus {
  return (DEMO_IDENTITY_STATUSES as readonly string[]).includes(value);
}

function isPersona(value: string | null): value is DemoPersonaKey {
  return value !== null && (DEMO_PERSONAS as readonly string[]).includes(value);
}

function isoOrNull(value: Date | string | null): string | null {
  if (value === null) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function failClosedIdentity(): DemoIdentity {
  return {
    status: "mismatch_demo",
    assignmentId: null,
    organizationId: null,
    organizationSlug: null,
    persona: null,
    assignmentState: null,
    idleExpiresAt: null,
    expiresAt: null,
  };
}

// The authoritative classification lives in private.demo_current_identity(),
// which reads auth.users.raw_app_meta_data and the registry under the
// authenticated transaction's current_user_id. Raw metadata never reaches TS.
export async function classifyCurrentIdentity(
  claims: VerifiedClaims | null,
): Promise<DemoIdentity> {
  if (!claims || !claims.sub) {
    return failClosedIdentity();
  }
  const rows = await withUserTransaction(claims, (tx) =>
    tx.execute<IdentityRow>(
      sql`select status, assignment_id, organization_id, organization_slug,
                 persona, assignment_state, idle_expires_at, expires_at
            from private.demo_current_identity()`,
      "objects",
    ),
  );
  const row = rows[0];
  if (!row || !isStatus(row.status)) {
    return failClosedIdentity();
  }
  return {
    status: row.status,
    assignmentId: row.assignment_id,
    organizationId: row.organization_id,
    organizationSlug: row.organization_slug,
    persona: isPersona(row.persona) ? row.persona : null,
    assignmentState: row.assignment_state,
    idleExpiresAt: isoOrNull(row.idle_expires_at),
    expiresAt: isoOrNull(row.expires_at),
  };
}

// Request-scoped memoisation for route/page/action work. Proxy calls the
// uncached function directly because it runs outside the React request cache.
export const getCurrentIdentity = cache(
  async (claims: VerifiedClaims): Promise<DemoIdentity> =>
    classifyCurrentIdentity(claims),
);

export function isRealIdentity(
  identity: DemoIdentity | null,
): identity is DemoIdentity & { status: "real" } {
  return identity?.status === "real";
}

// Explicit real-identity guard for service-role upload helpers and shared
// mutation entry points. Fails closed for every non-real classification.
export async function assertRealIdentityClaims(
  claims: VerifiedClaims | null,
): Promise<void> {
  if (!claims || !claims.sub) {
    throw new UnauthenticatedError();
  }
  const identity = await classifyCurrentIdentity(claims);
  if (!isRealIdentity(identity)) {
    throw new ForbiddenError();
  }
}

export function isActiveDemoIdentity(
  identity: DemoIdentity | null,
): identity is ActiveDemoIdentity {
  return (
    identity?.status === "active_demo" &&
    typeof identity.assignmentId === "string" &&
    typeof identity.organizationId === "string" &&
    typeof identity.organizationSlug === "string" &&
    typeof identity.persona === "string" &&
    identity.assignmentState === "active"
  );
}
