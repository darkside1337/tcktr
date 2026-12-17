import { z } from "zod";
import {
  MEMBERSHIP_STATUSES,
  ORGANIZATION_ROLES,
  type MembershipStatus,
  type OrganizationRole,
} from "../../lib/permissions/roles";

export const MEMBER_PAGE_SIZE = 8;
export type MemberListFilters = {
  q?: string;
  role?: OrganizationRole;
  status?: MembershipStatus;
  page: number;
};
export function parseMemberListSearchParams(
  input: Record<string, string | string[] | undefined> | undefined,
): MemberListFilters {
  void input;
  throw new Error("not implemented");
}
export function buildMemberListHref(
  organizationSlug: string,
  filters: MemberListFilters,
): string {
  void organizationSlug;
  void filters;
  throw new Error("not implemented");
}
export function hasMemberListFilters(filters: MemberListFilters): boolean {
  void filters;
  throw new Error("not implemented");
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
