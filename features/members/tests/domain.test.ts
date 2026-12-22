import { describe, expect, it } from "vitest";
import {
  MEMBER_STATUS_KEYS,
  canChangeMemberRole,
  canChangeMemberStatus,
  canManageMembers,
  isMemberStatusTransitionAllowed,
  type MemberStatusAction,
} from "@/features/members/domain";
import { createTestTranslator } from "@/tests/support/i18n";
import type { MembershipFacts } from "@/lib/permissions/matrix";
import type {
  MembershipStatus,
  OrganizationRole,
} from "@/lib/permissions/roles";

const ACTIVE_OWNER: MembershipFacts = { role: "owner", status: "active" };
const ACTIVE_ADMIN: MembershipFacts = { role: "admin", status: "active" };
const ACTIVE_AGENT: MembershipFacts = { role: "agent", status: "active" };
const ACTIVE_CUSTOMER: MembershipFacts = { role: "customer", status: "active" };
const SUSPENDED_ADMIN: MembershipFacts = {
  role: "admin",
  status: "suspended",
};

function target(
  role: OrganizationRole,
  status: MembershipStatus,
): { role: OrganizationRole; status: MembershipStatus } {
  return { role, status };
}

describe("MEMBER_STATUS_KEYS", () => {
  const en = createTestTranslator("en-GB");
  const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

  it("maps every membership status to its catalog key", () => {
    expect(MEMBER_STATUS_KEYS).toEqual({
      active: "Members.status.active",
      suspended: "Members.status.suspended",
      removed: "Members.status.removed",
      deleted_user: "Members.status.deletedUser",
    });
  });

  it("resolves the English and glossary Arabic labels", () => {
    expect(en(MEMBER_STATUS_KEYS.active)).toBe("Active");
    expect(en(MEMBER_STATUS_KEYS.suspended)).toBe("Suspended");
    expect(en(MEMBER_STATUS_KEYS.removed)).toBe("Removed");
    expect(en(MEMBER_STATUS_KEYS.deleted_user)).toBe("Deleted");

    expect(ar(MEMBER_STATUS_KEYS.active)).toBe("نشط");
    expect(ar(MEMBER_STATUS_KEYS.suspended)).toBe("موقوف");
    expect(ar(MEMBER_STATUS_KEYS.removed)).toBe("مُزال");
    expect(ar(MEMBER_STATUS_KEYS.deleted_user)).toBe("محذوف");
  });
});

describe("canManageMembers", () => {
  it("allows only active owners and admins", () => {
    expect(canManageMembers(ACTIVE_OWNER)).toBe(true);
    expect(canManageMembers(ACTIVE_ADMIN)).toBe(true);
    expect(canManageMembers(ACTIVE_AGENT)).toBe(false);
    expect(canManageMembers(ACTIVE_CUSTOMER)).toBe(false);
    expect(canManageMembers(SUSPENDED_ADMIN)).toBe(false);
    expect(canManageMembers({ role: "owner", status: "removed" })).toBe(false);
    expect(canManageMembers({ role: "admin", status: "deleted_user" })).toBe(
      false,
    );
  });
});

describe("isMemberStatusTransitionAllowed", () => {
  it("permits only the documented active/suspended/removed transitions", () => {
    expect(isMemberStatusTransitionAllowed("active", "suspend")).toBe(true);
    expect(isMemberStatusTransitionAllowed("active", "remove")).toBe(true);
    expect(isMemberStatusTransitionAllowed("active", "reactivate")).toBe(false);
    expect(isMemberStatusTransitionAllowed("suspended", "suspend")).toBe(false);
    expect(isMemberStatusTransitionAllowed("suspended", "remove")).toBe(true);
    expect(isMemberStatusTransitionAllowed("suspended", "reactivate")).toBe(
      true,
    );
    expect(isMemberStatusTransitionAllowed("removed", "suspend")).toBe(false);
    expect(isMemberStatusTransitionAllowed("removed", "remove")).toBe(false);
    expect(isMemberStatusTransitionAllowed("removed", "reactivate")).toBe(true);
  });

  it("makes deleted_user terminal", () => {
    const actions: MemberStatusAction[] = ["suspend", "remove", "reactivate"];
    for (const action of actions) {
      expect(isMemberStatusTransitionAllowed("deleted_user", action)).toBe(
        false,
      );
    }
  });
});

describe("canChangeMemberRole", () => {
  it.each([ACTIVE_OWNER, ACTIVE_ADMIN])(
    "allows an active administrator to change an active admin or agent",
    (actor) => {
      expect(canChangeMemberRole(actor, target("admin", "active"))).toBe(true);
      expect(canChangeMemberRole(actor, target("agent", "active"))).toBe(true);
    },
  );

  it("never allows changing an active owner or a non-admin/agent target", () => {
    expect(canChangeMemberRole(ACTIVE_OWNER, target("owner", "active"))).toBe(
      false,
    );
    expect(canChangeMemberRole(ACTIVE_ADMIN, target("owner", "active"))).toBe(
      false,
    );
    expect(
      canChangeMemberRole(ACTIVE_OWNER, target("customer", "active")),
    ).toBe(false);
    expect(
      canChangeMemberRole(ACTIVE_OWNER, target("admin", "suspended")),
    ).toBe(false);
    expect(canChangeMemberRole(ACTIVE_OWNER, target("agent", "removed"))).toBe(
      false,
    );
    expect(
      canChangeMemberRole(ACTIVE_OWNER, target("agent", "deleted_user")),
    ).toBe(false);
  });

  it("rejects agents, customers and non-active actors", () => {
    for (const actor of [ACTIVE_AGENT, ACTIVE_CUSTOMER, SUSPENDED_ADMIN]) {
      expect(canChangeMemberRole(actor, target("agent", "active"))).toBe(false);
    }
  });
});

describe("canChangeMemberStatus", () => {
  it("allows active administrators to apply legal status transitions", () => {
    for (const actor of [ACTIVE_OWNER, ACTIVE_ADMIN]) {
      for (const role of ["admin", "agent", "customer"] as const) {
        expect(
          canChangeMemberStatus(actor, target(role, "active"), "suspend"),
        ).toBe(true);
        expect(
          canChangeMemberStatus(actor, target(role, "active"), "remove"),
        ).toBe(true);
        expect(
          canChangeMemberStatus(actor, target(role, "suspended"), "remove"),
        ).toBe(true);
        expect(
          canChangeMemberStatus(actor, target(role, "suspended"), "reactivate"),
        ).toBe(true);
        expect(
          canChangeMemberStatus(actor, target(role, "removed"), "reactivate"),
        ).toBe(true);
      }
    }
  });

  it("protects an active owner from every status action", () => {
    const actions: MemberStatusAction[] = ["suspend", "remove", "reactivate"];
    for (const action of actions) {
      expect(
        canChangeMemberStatus(ACTIVE_ADMIN, target("owner", "active"), action),
      ).toBe(false);
      expect(
        canChangeMemberStatus(ACTIVE_OWNER, target("owner", "active"), action),
      ).toBe(false);
    }
  });

  it("rejects deleted_user targets and illegal transitions", () => {
    const actions: MemberStatusAction[] = ["suspend", "remove", "reactivate"];
    for (const action of actions) {
      expect(
        canChangeMemberStatus(
          ACTIVE_OWNER,
          target("agent", "deleted_user"),
          action,
        ),
      ).toBe(false);
    }
    expect(
      canChangeMemberStatus(
        ACTIVE_OWNER,
        target("agent", "active"),
        "reactivate",
      ),
    ).toBe(false);
    expect(
      canChangeMemberStatus(
        ACTIVE_OWNER,
        target("agent", "suspended"),
        "suspend",
      ),
    ).toBe(false);
    expect(
      canChangeMemberStatus(ACTIVE_OWNER, target("agent", "removed"), "remove"),
    ).toBe(false);
  });

  it("rejects non-administrator and non-active actors", () => {
    for (const actor of [ACTIVE_AGENT, ACTIVE_CUSTOMER, SUSPENDED_ADMIN]) {
      expect(
        canChangeMemberStatus(actor, target("agent", "active"), "suspend"),
      ).toBe(false);
    }
  });
});
