import { describe, expect, it } from "vitest";
import {
  MEMBER_PAGE_SIZE,
  buildMemberListHref,
  hasMemberListFilters,
  parseMemberListSearchParams,
  updateMemberRoleInputSchema,
  updateMemberStatusInputSchema,
} from "@/features/members/schemas";

const ORGANIZATION_ID = "9a400000-0000-4000-8000-000000000001";
const MEMBERSHIP_ID = "9a500000-0000-4000-8000-000000000001";

describe("member list search params", () => {
  it("pins the page size at 8", () => {
    expect(MEMBER_PAGE_SIZE).toBe(8);
  });

  it("falls back to defaults when nothing is provided", () => {
    expect(parseMemberListSearchParams(undefined)).toEqual({
      q: "",
      role: undefined,
      status: undefined,
      page: 1,
    });
    expect(parseMemberListSearchParams({})).toEqual({
      q: "",
      role: undefined,
      status: undefined,
      page: 1,
    });
  });

  it("keeps valid filter and page values", () => {
    expect(
      parseMemberListSearchParams({
        q: "  Tom  ",
        role: "admin",
        status: "deleted_user",
        page: "3",
      }),
    ).toEqual({
      q: "Tom",
      role: "admin",
      status: "deleted_user",
      page: 3,
    });
  });

  it("treats repeated or invalid values as absent per field", () => {
    expect(
      parseMemberListSearchParams({
        q: ["a", "b"],
        role: "owner-ish",
        status: "deleted",
        page: "0",
      }),
    ).toEqual({
      q: "",
      role: undefined,
      status: undefined,
      page: 1,
    });
    expect(
      parseMemberListSearchParams({ role: ["admin", "agent"] }).role,
    ).toBeUndefined();
    expect(
      parseMemberListSearchParams({ status: ["active", "removed"] }).status,
    ).toBeUndefined();
    expect(parseMemberListSearchParams({ page: "2.5" }).page).toBe(1);
  });

  it("builds a canonical href with stable key order and omitted page 1", () => {
    const base = parseMemberListSearchParams({});
    expect(buildMemberListHref("acme", base)).toBe("/o/acme/members");
    expect(buildMemberListHref("acme", { ...base, page: 1 })).toBe(
      "/o/acme/members",
    );
    expect(
      buildMemberListHref("acme", {
        q: "a&b=c #d",
        role: "agent",
        status: "suspended",
        page: 2,
      }),
    ).toBe(
      "/o/acme/members?q=a%26b%3Dc+%23d&role=agent&status=suspended&page=2",
    );
  });

  it("knows whether a filter is active, ignoring the page number", () => {
    const base = parseMemberListSearchParams({});
    expect(hasMemberListFilters(base)).toBe(false);
    expect(hasMemberListFilters({ ...base, page: 2 })).toBe(false);
    expect(hasMemberListFilters({ ...base, q: "x" })).toBe(true);
    expect(hasMemberListFilters({ ...base, role: "admin" })).toBe(true);
    expect(hasMemberListFilters({ ...base, status: "active" })).toBe(true);
  });
});

describe("member mutation input schemas", () => {
  it("accepts admin/agent role changes with valid UUIDs", () => {
    expect(
      updateMemberRoleInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        role: "agent",
        expectedRole: "admin",
      }).success,
    ).toBe(true);
  });

  it("rejects owner and customer role changes or malformed ids", () => {
    for (const role of ["owner", "customer"]) {
      expect(
        updateMemberRoleInputSchema.safeParse({
          organizationId: ORGANIZATION_ID,
          membershipId: MEMBERSHIP_ID,
          role,
          expectedRole: "admin",
        }).success,
      ).toBe(false);
      expect(
        updateMemberRoleInputSchema.safeParse({
          organizationId: ORGANIZATION_ID,
          membershipId: MEMBERSHIP_ID,
          role: "admin",
          expectedRole: role,
        }).success,
      ).toBe(false);
    }
    expect(
      updateMemberRoleInputSchema.safeParse({
        organizationId: "not-a-uuid",
        membershipId: MEMBERSHIP_ID,
        role: "admin",
        expectedRole: "agent",
      }).success,
    ).toBe(false);
  });

  it("accepts suspend, remove and reactivate with every membership status as expectedStatus", () => {
    for (const action of ["suspend", "remove", "reactivate"]) {
      for (const expectedStatus of [
        "active",
        "suspended",
        "removed",
        "deleted_user",
      ]) {
        expect(
          updateMemberStatusInputSchema.safeParse({
            organizationId: ORGANIZATION_ID,
            membershipId: MEMBERSHIP_ID,
            action,
            expectedStatus,
          }).success,
        ).toBe(true);
      }
    }
  });

  it("rejects unknown actions and statuses", () => {
    expect(
      updateMemberStatusInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        action: "delete",
        expectedStatus: "active",
      }).success,
    ).toBe(false);
    expect(
      updateMemberStatusInputSchema.safeParse({
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        action: "suspend",
        expectedStatus: "gone",
      }).success,
    ).toBe(false);
  });
});
