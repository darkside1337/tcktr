import { describe, expect, it } from "vitest";
import {
  decideMembershipTransition,
  deriveInvitationStatus,
  normalizeEmail,
  type ViewerMembership,
} from "@/features/invitations/domain/invitation";

describe("deriveInvitationStatus", () => {
  it("treats an expiry equal to now as expired and one millisecond later as pending", () => {
    const now = new Date("2026-12-12T12:00:00.000Z");

    expect(
      deriveInvitationStatus(
        {
          expiresAt: "2026-12-12T12:00:00.000Z",
          acceptedAt: null,
          revokedAt: null,
        },
        now,
      ),
    ).toBe("expired");

    expect(
      deriveInvitationStatus(
        {
          expiresAt: "2026-12-12T12:00:00.001Z",
          acceptedAt: null,
          revokedAt: null,
        },
        now,
      ),
    ).toBe("pending");
  });

  it("prefers accepted over revoked and expired, and revoked over expired", () => {
    const now = new Date("2026-12-12T12:00:00.000Z");
    const expired = "2026-12-01T00:00:00.000Z";

    expect(
      deriveInvitationStatus(
        {
          expiresAt: expired,
          acceptedAt: "2026-12-02T00:00:00.000Z",
          revokedAt: "2026-12-03T00:00:00.000Z",
        },
        now,
      ),
    ).toBe("accepted");

    expect(
      deriveInvitationStatus(
        {
          expiresAt: expired,
          acceptedAt: null,
          revokedAt: "2026-12-03T00:00:00.000Z",
        },
        now,
      ),
    ).toBe("revoked");

    expect(
      deriveInvitationStatus(
        {
          expiresAt: expired,
          acceptedAt: null,
          revokedAt: null,
        },
        now,
      ),
    ).toBe("expired");
  });

  it("accepts Date values as well as ISO strings", () => {
    const now = new Date("2026-12-12T12:00:00.000Z");

    expect(
      deriveInvitationStatus(
        {
          expiresAt: new Date("2026-12-19T12:00:00.000Z"),
          acceptedAt: null,
          revokedAt: null,
        },
        now,
      ),
    ).toBe("pending");
  });
});

describe("normalizeEmail", () => {
  it("trims and lowercases without changing the address otherwise", () => {
    expect(normalizeEmail("  Grace.Tan@Northwind.CO ")).toBe(
      "grace.tan@northwind.co",
    );
    expect(normalizeEmail("a@b.test")).toBe("a@b.test");
  });
});

describe("decideMembershipTransition", () => {
  const membership = (
    role: ViewerMembership["role"],
    status: ViewerMembership["status"],
  ): ViewerMembership => ({ role, status });

  it("creates a membership when the viewer has none", () => {
    expect(
      decideMembershipTransition({
        invitedRole: "customer",
        membership: null,
      }),
    ).toBe("create");
  });

  it("accepts an active membership with the same role idempotently", () => {
    expect(
      decideMembershipTransition({
        invitedRole: "agent",
        membership: membership("agent", "active"),
      }),
    ).toBe("same-role");
  });

  it("rejects an active membership with a different role", () => {
    expect(
      decideMembershipTransition({
        invitedRole: "agent",
        membership: membership("customer", "active"),
      }),
    ).toBe("role-conflict");
  });

  it("reactivates a removed membership and updates the role", () => {
    expect(
      decideMembershipTransition({
        invitedRole: "admin",
        membership: membership("agent", "removed"),
      }),
    ).toBe("reactivate");
  });

  it("rejects suspended and deleted_user memberships regardless of role", () => {
    expect(
      decideMembershipTransition({
        invitedRole: "customer",
        membership: membership("customer", "suspended"),
      }),
    ).toBe("suspended");

    expect(
      decideMembershipTransition({
        invitedRole: "customer",
        membership: membership("customer", "deleted_user"),
      }),
    ).toBe("deleted-user");
  });
});
