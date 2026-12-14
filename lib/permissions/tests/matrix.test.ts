import { describe, expect, it } from "vitest";
import {
  CAPABILITY_MATRIX,
  canChangeAssignee,
  isEligibleAssignee,
  type CapabilityCell,
  type CapabilityId,
} from "../matrix";
import {
  MEMBERSHIP_STATUSES,
  ORGANIZATION_ROLES,
  type MembershipStatus,
  type OrganizationRole,
} from "../roles";

// SPEC §7.2.1 transcribed as data. The matrix under test must match every cell;
// a new capability or role cannot be added on one side alone.
const SPEC_CAPABILITY_MATRIX: Record<
  CapabilityId,
  Record<OrganizationRole, CapabilityCell>
> = {
  read_organization: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  view_members: { owner: "yes", admin: "yes", agent: "yes", customer: "no" },
  manage_organization_settings: {
    owner: "yes",
    admin: "yes",
    agent: "no",
    customer: "no",
  },
  manage_members: { owner: "yes", admin: "yes", agent: "no", customer: "no" },
  transfer_or_leave_organization: {
    owner: "no",
    admin: "no",
    agent: "no",
    customer: "no",
  },
  view_tickets: { owner: "all", admin: "all", agent: "all", customer: "own" },
  create_ticket: { owner: "no", admin: "no", agent: "no", customer: "yes" },
  assign_tickets: {
    owner: "any-active-staff",
    admin: "any-active-staff",
    agent: "self-only",
    customer: "no",
  },
  change_ticket_status: {
    owner: "transition-matrix",
    admin: "transition-matrix",
    agent: "transition-matrix",
    customer: "reply-reopen-only",
  },
  change_ticket_priority: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "no",
  },
  post_public_reply: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "own",
  },
  write_internal_notes: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "no",
  },
  view_ticket_history: {
    owner: "full",
    admin: "full",
    agent: "full",
    customer: "public-status",
  },
  view_organization_audit_log: {
    owner: "yes",
    admin: "yes",
    agent: "no",
    customer: "no",
  },
  read_own_notifications: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  mark_own_notifications_read: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  update_own_profile: {
    owner: "yes",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
  resend_or_cancel_invitations: {
    owner: "yes",
    admin: "yes",
    agent: "no",
    customer: "no",
  },
  delete_own_account: {
    owner: "blocked",
    admin: "yes",
    agent: "yes",
    customer: "yes",
  },
};

describe("CAPABILITY_MATRIX", () => {
  it("defines exactly the SPEC §7.2.1 capabilities", () => {
    expect(Object.keys(CAPABILITY_MATRIX).sort()).toEqual(
      Object.keys(SPEC_CAPABILITY_MATRIX).sort(),
    );
  });

  it("matches every cell of SPEC §7.2.1", () => {
    for (const capability of Object.keys(
      SPEC_CAPABILITY_MATRIX,
    ) as CapabilityId[]) {
      for (const role of ORGANIZATION_ROLES) {
        expect(
          CAPABILITY_MATRIX[capability][role],
          `${capability}.${role}`,
        ).toBe(SPEC_CAPABILITY_MATRIX[capability][role]);
      }
    }
  });
});

const ACTOR_A = "a1000000-0000-4000-8000-000000000001";
const ACTOR_B = "a1000000-0000-4000-8000-000000000002";

describe("isEligibleAssignee", () => {
  const eligible: Record<OrganizationRole, MembershipStatus[]> = {
    owner: ["active"],
    admin: ["active"],
    agent: ["active"],
    customer: [],
  };

  const cases = ORGANIZATION_ROLES.flatMap((role) =>
    MEMBERSHIP_STATUSES.map(
      (status) => [role, status, eligible[role].includes(status)] as const,
    ),
  );

  it.each(cases)("%s %s is eligible=%s", (role, status, expected) => {
    expect(isEligibleAssignee({ role, status })).toBe(expected);
  });

  it("rejects a suspended, removed or deleted staff member and every customer", () => {
    for (const role of ["owner", "admin", "agent"] as const) {
      for (const status of ["suspended", "removed", "deleted_user"] as const) {
        expect(isEligibleAssignee({ role, status }), `${role}/${status}`).toBe(
          false,
        );
      }
    }
    for (const status of MEMBERSHIP_STATUSES) {
      expect(isEligibleAssignee({ role: "customer", status })).toBe(false);
    }
  });
});

type Actor = { role: OrganizationRole; status: MembershipStatus };

describe("canChangeAssignee", () => {
  it.each(["owner", "admin"] as const)(
    "%s may assign any target and unassign, including another teammate's ticket",
    (role) => {
      const actor = { userId: ACTOR_A, role, status: "active" as const };

      expect(
        canChangeAssignee({
          actor,
          currentAssigneeUserId: null,
          targetAssigneeUserId: ACTOR_B,
        }),
      ).toBe(true);
      expect(
        canChangeAssignee({
          actor,
          currentAssigneeUserId: null,
          targetAssigneeUserId: null,
        }),
      ).toBe(true);
      expect(
        canChangeAssignee({
          actor,
          currentAssigneeUserId: ACTOR_A,
          targetAssigneeUserId: ACTOR_B,
        }),
      ).toBe(true);
      expect(
        canChangeAssignee({
          actor,
          currentAssigneeUserId: ACTOR_B,
          targetAssigneeUserId: null,
        }),
      ).toBe(true);
      expect(
        canChangeAssignee({
          actor,
          currentAssigneeUserId: ACTOR_B,
          targetAssigneeUserId: ACTOR_A,
        }),
      ).toBe(true);
    },
  );

  it("lets an agent self-assign an unassigned ticket and a self-assigned ticket", () => {
    const actor = {
      userId: ACTOR_A,
      role: "agent" as const,
      status: "active" as const,
    };

    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: null,
        targetAssigneeUserId: ACTOR_A,
      }),
    ).toBe(true);
    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: ACTOR_A,
        targetAssigneeUserId: ACTOR_A,
      }),
    ).toBe(true);
  });

  it("lets an agent unassign themselves and leave an unassigned ticket unassigned", () => {
    const actor = {
      userId: ACTOR_A,
      role: "agent" as const,
      status: "active" as const,
    };

    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: ACTOR_A,
        targetAssigneeUserId: null,
      }),
    ).toBe(true);
    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: null,
        targetAssigneeUserId: null,
      }),
    ).toBe(true);
  });

  it("rejects an agent assigning another user or changing another teammate's ticket", () => {
    const actor = {
      userId: ACTOR_A,
      role: "agent" as const,
      status: "active" as const,
    };

    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: null,
        targetAssigneeUserId: ACTOR_B,
      }),
    ).toBe(false);
    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: ACTOR_B,
        targetAssigneeUserId: null,
      }),
    ).toBe(false);
    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: ACTOR_B,
        targetAssigneeUserId: ACTOR_A,
      }),
    ).toBe(false);
    expect(
      canChangeAssignee({
        actor,
        currentAssigneeUserId: ACTOR_B,
        targetAssigneeUserId: ACTOR_B,
      }),
    ).toBe(false);
  });

  it("rejects a customer actor and every inactive actor", () => {
    expect(
      canChangeAssignee({
        actor: { userId: ACTOR_A, role: "customer", status: "active" },
        currentAssigneeUserId: null,
        targetAssigneeUserId: null,
      }),
    ).toBe(false);

    for (const role of [
      "owner",
      "admin",
      "agent",
      "customer",
    ] as Actor["role"][]) {
      for (const status of ["suspended", "removed", "deleted_user"] as const) {
        expect(
          canChangeAssignee({
            actor: { userId: ACTOR_A, role, status },
            currentAssigneeUserId: null,
            targetAssigneeUserId: ACTOR_A,
          }),
          `${role}/${status}`,
        ).toBe(false);
      }
    }
  });
});
