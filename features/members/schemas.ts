import { z } from "zod";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import {
  MEMBERSHIP_STATUSES,
  ORGANIZATION_ROLES,
  type MembershipStatus,
  type OrganizationRole,
} from "@/lib/permissions/roles";

export const MEMBER_PAGE_SIZE = 8;
export type MemberListFilters = {
  q?: string;
  role?: OrganizationRole;
  status?: MembershipStatus;
  page: number;
};

const SEARCH_MAX_LENGTH = 200;
const PAGE_MAX = 100_000;

const memberListSearchParamsSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_LENGTH).optional().catch(undefined),
  role: z.enum(ORGANIZATION_ROLES).optional().catch(undefined),
  status: z.enum(MEMBERSHIP_STATUSES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(PAGE_MAX).catch(1),
});

export function parseMemberListSearchParams(
  input: Record<string, string | string[] | undefined> | undefined,
): MemberListFilters {
  const parsed = memberListSearchParamsSchema.parse(input ?? {});

  return {
    q: parsed.q ?? "",
    role: parsed.role,
    status: parsed.status,
    page: parsed.page,
  };
}

export function buildMemberListHref(
  organizationSlug: string,
  filters: MemberListFilters,
  mode: WorkspaceMode = "real",
): string {
  const params = new URLSearchParams();

  if (filters.q) params.set("q", filters.q);
  if (filters.role) params.set("role", filters.role);
  if (filters.status) params.set("status", filters.status);
  if (filters.page > 1) params.set("page", String(filters.page));

  const query = params.toString();
  return `${workspacePath(mode, organizationSlug, "/members")}${query ? `?${query}` : ""}`;
}

export function hasMemberListFilters(filters: MemberListFilters): boolean {
  return Boolean(filters.q || filters.role || filters.status);
}

export const updateMemberRoleInputSchema = z.object({
  organizationId: z.uuid(),
  membershipId: z.uuid(),
  role: z.enum(["admin", "agent"]),
  expectedRole: z.enum(["admin", "agent"]),
});
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleInputSchema>;

export const updateMemberStatusInputSchema = z.object({
  organizationId: z.uuid(),
  membershipId: z.uuid(),
  action: z.enum(["suspend", "remove", "reactivate"]),
  expectedStatus: z.enum(MEMBERSHIP_STATUSES),
});
export type UpdateMemberStatusInput = z.infer<
  typeof updateMemberStatusInputSchema
>;
