import { describe, expect, it } from "vitest";
import {
  ADMINISTRATOR_ROLES,
  ORGANIZATION_ROLES,
  STAFF_ROLES,
  isAdministratorRole,
  isOrganizationRole,
  isOwnerRole,
  isStaffRole,
} from "@/lib/permissions/roles";

describe("organization role vocabulary", () => {
  it("lists the four roles once", () => {
    expect(ORGANIZATION_ROLES).toEqual(["owner", "admin", "agent", "customer"]);
  });

  it("derives staff and administrator membership from that vocabulary", () => {
    expect(STAFF_ROLES).toEqual(["owner", "admin", "agent"]);
    expect(ADMINISTRATOR_ROLES).toEqual(["owner", "admin"]);

    for (const role of STAFF_ROLES) {
      expect(ORGANIZATION_ROLES).toContain(role);
    }
    for (const role of ADMINISTRATOR_ROLES) {
      expect(STAFF_ROLES).toContain(role);
    }
  });
});

describe("role predicates", () => {
  it.each([
    ["owner", true, true, true],
    ["admin", true, true, false],
    ["agent", true, false, false],
    ["customer", false, false, false],
  ] as const)(
    "%s is staff=%s administrator=%s owner=%s",
    (role, staff, administrator, owner) => {
      expect(isOrganizationRole(role)).toBe(true);
      expect(isStaffRole(role)).toBe(staff);
      expect(isAdministratorRole(role)).toBe(administrator);
      expect(isOwnerRole(role)).toBe(owner);
    },
  );

  it("rejects values outside the vocabulary", () => {
    for (const value of ["", "Owner", "superuser", null, undefined]) {
      expect(isOrganizationRole(value), String(value)).toBe(false);
      expect(isStaffRole(value), String(value)).toBe(false);
      expect(isAdministratorRole(value), String(value)).toBe(false);
      expect(isOwnerRole(value), String(value)).toBe(false);
    }
  });
});
