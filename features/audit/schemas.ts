import { z } from "zod";

export const AUDIT_LOG_PAGE_SIZE = 8;

export const AUDIT_DATE_RANGES = ["24h", "7d", "30d", "all"] as const;
export type AuditDateRange = (typeof AUDIT_DATE_RANGES)[number];
export const AUDIT_DATE_RANGE_LABELS: Record<AuditDateRange, string> = {
  "24h": "Last 24 hours",
  "7d": "7 days",
  "30d": "30 days",
  all: "All time",
};

export const AUDIT_LOG_EVENT_TYPES = [
  "invitation.created",
  "invitation.regenerated",
  "invitation.accepted",
  "invitation.revoked",
  "membership.removed",
  "membership.suspended",
  "membership.reactivated",
  "membership.role_changed",
  "membership.account_deleted",
] as const;
export type AuditLogEventType = (typeof AUDIT_LOG_EVENT_TYPES)[number];
export const AUDIT_EVENT_TYPE_LABELS: Record<AuditLogEventType, string> = {
  "invitation.created": "Invitation created",
  "invitation.regenerated": "Invitation resent",
  "invitation.accepted": "Invitation accepted",
  "invitation.revoked": "Invitation revoked",
  "membership.removed": "Member removed",
  "membership.suspended": "Member suspended",
  "membership.reactivated": "Member reactivated",
  "membership.role_changed": "Member role changed",
  "membership.account_deleted": "Deleted their account",
};

export const auditLogSearchParamsSchema = z.object({
  type: z.enum(AUDIT_LOG_EVENT_TYPES).optional().catch(undefined),
  actor: z.uuid().optional().catch(undefined),
  range: z.enum(AUDIT_DATE_RANGES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

export type AuditLogFilters = {
  type?: AuditLogEventType;
  actor?: string;
  range: AuditDateRange;
  page: number;
};

export function parseAuditLogSearchParams(
  input: Record<string, string | string[] | undefined> | undefined,
): AuditLogFilters {
  throw new Error("not implemented");
}

export function buildAuditLogHref(
  organizationSlug: string,
  filters: AuditLogFilters,
): string {
  throw new Error("not implemented");
}

export function hasAuditLogFilters(filters: AuditLogFilters): boolean {
  throw new Error("not implemented");
}
