import { z } from "zod";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import type { MessageKey } from "@/lib/i18n/message-key";

export const AUDIT_LOG_PAGE_SIZE = 8;

// The snapshot boundary is the newest (created_at, id) at the first load. It is
// carried in the URL so every page of one visit reads the same frozen log, and
// the timestamp keeps all six fractional digits: audit rows can tie on the
// millisecond while still ordering by their microseconds.
const AUDIT_AS_OF_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{6})Z$/;
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditLogSnapshot = { createdAt: string; id: string };

export function encodeAuditLogAsOf(snapshot: AuditLogSnapshot): string {
  return `${snapshot.createdAt}_${snapshot.id.toLowerCase()}`;
}

function isCalendarTimestamp(value: string): boolean {
  const match = AUDIT_AS_OF_TIMESTAMP.exec(value);
  if (!match) return false;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second
  );
}

// A malformed boundary is ignored rather than rejected: the page then starts a
// fresh snapshot, which is always safe and never widens what a reader can see.
export function parseAuditLogAsOf(
  value: string | null | undefined,
): AuditLogSnapshot | null {
  if (!value) return null;
  const separator = value.lastIndexOf("_");
  if (separator <= 0) return null;
  const createdAt = value.slice(0, separator);
  const id = value.slice(separator + 1);
  if (!isCalendarTimestamp(createdAt) || !UUID_PATTERN.test(id)) {
    return null;
  }
  return { createdAt, id: id.toLowerCase() };
}

export const AUDIT_DATE_RANGES = ["24h", "7d", "30d", "all"] as const;
export type AuditDateRange = (typeof AUDIT_DATE_RANGES)[number];
export const AUDIT_DATE_RANGE_KEYS: Record<AuditDateRange, MessageKey> = {
  "24h": "Audit.filters.range.last24Hours",
  "7d": "Audit.filters.range.sevenDays",
  "30d": "Audit.filters.range.thirtyDays",
  all: "Audit.filters.range.allTime",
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
export const AUDIT_EVENT_TYPE_KEYS: Record<AuditLogEventType, MessageKey> = {
  "invitation.created": "Audit.Events.invitationCreated.label",
  "invitation.regenerated": "Audit.Events.invitationRegenerated.label",
  "invitation.accepted": "Audit.Events.invitationAccepted.label",
  "invitation.revoked": "Audit.Events.invitationRevoked.label",
  "membership.removed": "Audit.Events.membershipRemoved.label",
  "membership.suspended": "Audit.Events.membershipSuspended.label",
  "membership.reactivated": "Audit.Events.membershipReactivated.label",
  "membership.role_changed": "Audit.Events.membershipRoleChanged.label",
  "membership.account_deleted": "Audit.Events.membershipAccountDeleted.label",
};

export const auditLogSearchParamsSchema = z.object({
  type: z.enum(AUDIT_LOG_EVENT_TYPES).optional().catch(undefined),
  actor: z.uuid().optional().catch(undefined),
  range: z.enum(AUDIT_DATE_RANGES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
  asOf: z.string().optional().catch(undefined),
});

export type AuditLogFilters = {
  type?: AuditLogEventType;
  actor?: string;
  range: AuditDateRange;
  page: number;
  asOf?: string;
};

export function parseAuditLogSearchParams(
  input: Record<string, string | string[] | undefined> | undefined,
): AuditLogFilters {
  const parsed = auditLogSearchParamsSchema.parse(input ?? {});
  const asOf = parseAuditLogAsOf(parsed.asOf);

  return {
    type: parsed.type,
    actor: parsed.actor,
    range: parsed.range ?? "all",
    page: parsed.page,
    asOf: asOf ? encodeAuditLogAsOf(asOf) : undefined,
  };
}

// One canonical address for a filter set: page 1 and the default range are the
// bare URL, and the key order is stable so a redirect and a link cannot
// disagree.
export function buildAuditLogHref(
  organizationSlug: string,
  filters: AuditLogFilters,
  mode: WorkspaceMode = "real",
): string {
  const params = new URLSearchParams();

  if (filters.type) params.set("type", filters.type);
  if (filters.actor) params.set("actor", filters.actor);
  if (filters.range !== "all") params.set("range", filters.range);
  if (filters.page > 1) params.set("page", String(filters.page));
  if (filters.asOf) params.set("asOf", filters.asOf);

  const query = params.toString();
  return `${workspacePath(mode, organizationSlug, "/audit")}${query ? `?${query}` : ""}`;
}

export function hasAuditLogFilters(filters: AuditLogFilters): boolean {
  return Boolean(filters.type || filters.actor || filters.range !== "all");
}

// A fresh snapshot drops the pinned boundary and the page: the filters are the
// only thing a reader chose, so they survive while the snapshot is re-resolved.
export function freshAuditLogHref(
  organizationSlug: string,
  filters: AuditLogFilters,
  overrides: Partial<AuditLogFilters> = {},
  mode: WorkspaceMode = "real",
): string {
  return buildAuditLogHref(
    organizationSlug,
    {
      ...filters,
      asOf: undefined,
      ...overrides,
      page: 1,
    },
    mode,
  );
}
