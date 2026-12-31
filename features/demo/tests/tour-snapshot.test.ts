import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDemoRequestContext: vi.fn(),
  resolveOrganization: vi.fn(),
  cookies: vi.fn(),
  headers: vi.fn(),
  getTicketDetail: vi.fn(),
  getStaffTicketDetail: vi.fn(),
  listPublicMessages: vi.fn(),
  listThreadMessages: vi.fn(),
  listTicketEvents: vi.fn(),
}));

vi.mock("react", () => ({
  cache: <T>(fn: T) => fn,
}));
vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
  headers: mocks.headers,
}));
vi.mock("@/features/demo/server/guard", () => ({
  getDemoRequestContext: mocks.getDemoRequestContext,
}));
vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganization,
}));
vi.mock("@/features/tickets/queries", () => ({
  getTicketDetail: mocks.getTicketDetail,
  getStaffTicketDetail: mocks.getStaffTicketDetail,
}));
vi.mock("@/features/conversations/queries", () => ({
  listPublicMessages: mocks.listPublicMessages,
  listThreadMessages: mocks.listThreadMessages,
}));
vi.mock("@/features/audit/queries", () => ({
  listTicketEvents: mocks.listTicketEvents,
}));

import {
  DEMO_TOUR_COOKIE,
  type RequestCookiePair,
} from "@/features/demo/server/cookies";
import { getDemoTourContext } from "@/features/demo/server/tour-snapshot";
import type { DemoPersonaKey } from "@/features/demo/domain";

const ORG_SLUG = "harbour-supply";
const NOW = "2026-12-25T21:00:00.000Z";

const assignment = {
  assignmentId: "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationId: "9c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationSlug: ORG_SLUG,
  personaUserIds: {
    customer: "ac0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
    agent: "bc0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
    owner: "cc0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  },
  idleExpiresAt: "2026-12-25T22:00:00.000Z",
  expiresAt: "2026-12-25T23:00:00.000Z",
} as const;

const ORG_ID = assignment.organizationId;
const TICKET_PATH = `/demo/o/${ORG_SLUG}/tickets/1046`;
const DASHBOARD_PATH = `/demo/o/${ORG_SLUG}`;

const customerTicket = {
  id: "ticket-1",
  number: 1046,
  subject: "Refund missing from February invoice",
  status: "open",
  version: 1,
  createdAt: "2026-12-20T09:00:00.000Z",
  updatedAt: "2026-12-20T09:00:00.000Z",
};

const staffTicket = {
  ...customerTicket,
  priority: "normal",
  requester: { displayName: "Maya Chen", isDeleted: false, requestCount: 1 },
  assignee: null,
};

function resolvedOrg(role: string) {
  return {
    organization: { id: ORG_ID, name: "Harbour Supply", slug: ORG_SLUG },
    membership: { role, status: "active" },
    requestedSlug: ORG_SLUG,
  };
}

function demoContextFor(
  persona: DemoPersonaKey,
  claims: { sub: string; claims: Record<string, unknown> } = {
    sub: assignment.personaUserIds[persona],
    claims: {},
  },
) {
  return {
    status: "active" as const,
    assignment,
    claims,
    identity: {
      status: "active_demo" as const,
      assignmentId: assignment.assignmentId,
      organizationId: assignment.organizationId,
      organizationSlug: assignment.organizationSlug,
      persona,
      assignmentState: "active",
      idleExpiresAt: assignment.idleExpiresAt,
      expiresAt: assignment.expiresAt,
    },
    persona,
  };
}

function asPersona(persona: DemoPersonaKey) {
  const claims = {
    sub: assignment.personaUserIds[persona],
    claims: {} as Record<string, unknown>,
  };
  mocks.getDemoRequestContext.mockResolvedValue(
    demoContextFor(persona, claims),
  );
  mocks.resolveOrganization.mockResolvedValue(resolvedOrg(persona));
  return claims;
}

function stubCookies(pairs: RequestCookiePair[]) {
  mocks.cookies.mockResolvedValue({
    getAll: () => pairs,
    get: (name: string) => pairs.find((pair) => pair.name === name),
  });
}

function setTourCookie(value?: string) {
  stubCookies(value === undefined ? [] : [{ name: DEMO_TOUR_COOKIE, value }]);
}

function stubPathname(pathname: string | null) {
  mocks.headers.mockResolvedValue({
    get: (name: string) => (name === "x-tcktr-pathname" ? pathname : null),
  });
}

function page<T>(messages: T[]) {
  return { messages, hasMore: false, nextCursor: null };
}

function publicMessage(
  id: string,
  author: string,
  createdAt: string,
  isDeleted = false,
) {
  return {
    id,
    body: `body ${id}`,
    createdAt,
    author: { displayName: author, isDeleted },
    attachments: [],
  };
}

function threadMessage(
  id: string,
  author: string,
  createdAt: string,
  visibility: "public" | "internal",
) {
  return { ...publicMessage(id, author, createdAt), visibility };
}

const MAYA_1 = publicMessage("maya-1", "Maya Chen", "2026-12-20T10:00:00.000Z");
const MAYA_2 = publicMessage("maya-2", "Maya Chen", "2026-12-20T10:05:00.000Z");
const JORDAN_PUBLIC = publicMessage(
  "jordan-public",
  "Jordan Blake",
  "2026-12-20T10:10:00.000Z",
);
const JORDAN_INTERNAL = threadMessage(
  "jordan-internal",
  "Jordan Blake",
  "2026-12-20T10:15:00.000Z",
  "internal",
);

const ASSIGNED_TO_JORDAN = {
  id: "event-1",
  eventType: "ticket.assigned",
  actor: { kind: "system" },
  fromStatus: null,
  toStatus: null,
  fromPriority: null,
  toPriority: null,
  assigneeNames: {
    from: null,
    to: { kind: "user", name: "Jordan Blake" },
  },
  createdAt: "2026-12-20T09:30:00.000Z",
};

function setNow(iso: string) {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(iso));
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  setNow(NOW);
  asPersona("customer");
  setTourCookie();
  stubPathname(TICKET_PATH);
  mocks.getTicketDetail.mockResolvedValue(customerTicket);
  mocks.getStaffTicketDetail.mockResolvedValue(staffTicket);
  mocks.listPublicMessages.mockResolvedValue(page([]));
  mocks.listThreadMessages.mockResolvedValue(page([]));
  mocks.listTicketEvents.mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getDemoTourContext inactive and unauthenticated contexts", () => {
  it.each(["disabled", "none", "expired"] as const)(
    "returns an empty context when the demo status is %s",
    async (status) => {
      const demo = { status };
      mocks.getDemoRequestContext.mockResolvedValue(demo);

      await expect(getDemoTourContext(ORG_SLUG)).resolves.toEqual({
        demo,
        assignment: null,
        persona: null,
        snapshot: null,
        tourCookieFree: false,
        tourCookieClear: false,
        canResume: false,
        resumeStep: null,
        remainingSeconds: 0,
      });
      expect(mocks.resolveOrganization).not.toHaveBeenCalled();
      expect(mocks.cookies).not.toHaveBeenCalled();
      expect(mocks.headers).not.toHaveBeenCalled();
      expect(mocks.getTicketDetail).not.toHaveBeenCalled();
      expect(mocks.getStaffTicketDetail).not.toHaveBeenCalled();
    },
  );

  it("returns an empty context when the requested slug does not match the active assignment", async () => {
    const demo = {
      status: "active",
      assignment: { ...assignment, organizationSlug: "other-org" },
    };
    mocks.getDemoRequestContext.mockResolvedValue(demo);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context).toMatchObject({
      demo,
      assignment: null,
      persona: null,
      snapshot: null,
      tourCookieFree: false,
      canResume: false,
      resumeStep: null,
      remainingSeconds: 0,
    });
    expect(mocks.resolveOrganization).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.headers).not.toHaveBeenCalled();
  });

  it("returns an empty context when the active demo context lacks session claims/persona", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment,
    });

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context).toMatchObject({
      demo: { status: "active", assignment },
      assignment: null,
      persona: null,
      snapshot: null,
      tourCookieFree: false,
      canResume: false,
      resumeStep: null,
      remainingSeconds: 0,
    });
    expect(mocks.getTicketDetail).not.toHaveBeenCalled();
    expect(mocks.getStaffTicketDetail).not.toHaveBeenCalled();
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
  });
});

describe("getDemoTourContext persona and access resolution", () => {
  it.each([
    ["customer", TICKET_PATH, "pre"],
    ["agent", TICKET_PATH, "step2"],
    ["owner", DASHBOARD_PATH, "step4"],
  ] as const)(
    "maps exact claims to the %s persona and loads its guide data",
    async (persona, pathname, step) => {
      const claims = asPersona(persona);
      stubPathname(pathname);

      const context = await getDemoTourContext(ORG_SLUG);

      expect(context.persona).toBe(persona);
      expect(context.snapshot).toMatchObject({
        state: "GUIDE",
        persona,
        step,
        resumeStep: null,
      });
      expect(context.canResume).toBe(false);
      expect(context.resumeStep).toBeNull();
      expect(mocks.resolveOrganization).toHaveBeenCalledWith(claims, ORG_SLUG);
      if (persona === "customer") {
        expect(mocks.getTicketDetail).toHaveBeenCalledWith(
          claims,
          ORG_ID,
          1046,
        );
        expect(mocks.listPublicMessages).toHaveBeenCalledWith(
          claims,
          ORG_ID,
          "ticket-1",
        );
        expect(mocks.getStaffTicketDetail).not.toHaveBeenCalled();
        expect(mocks.listThreadMessages).not.toHaveBeenCalled();
        expect(mocks.listTicketEvents).not.toHaveBeenCalled();
      } else {
        expect(mocks.getStaffTicketDetail).toHaveBeenCalledWith(
          claims,
          ORG_ID,
          1046,
        );
        expect(mocks.listThreadMessages).toHaveBeenCalledWith(
          claims,
          ORG_ID,
          "ticket-1",
        );
        expect(mocks.listTicketEvents).toHaveBeenCalledWith(
          claims,
          ORG_ID,
          "ticket-1",
        );
        expect(mocks.getTicketDetail).not.toHaveBeenCalled();
        expect(mocks.listPublicMessages).not.toHaveBeenCalled();
      }
    },
  );

  it("maps a missing organisation membership to membership_lost", async () => {
    mocks.resolveOrganization.mockResolvedValue(null);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "OFF_SCRIPT",
      offScript: "membership_lost",
      accessIssue: "membership_lost",
      membershipRecovery: true,
      resumeStep: null,
    });
    expect(context.canResume).toBe(false);
    expect(context.resumeStep).toBeNull();
    expect(mocks.getTicketDetail).not.toHaveBeenCalled();
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
  });

  it.each([
    ["customer", "agent"],
    ["agent", "customer"],
    ["owner", "agent"],
  ] as const)(
    "maps a %s persona holding the %s role to role_lost",
    async (persona, role) => {
      asPersona(persona);
      mocks.resolveOrganization.mockResolvedValue(resolvedOrg(role));
      stubPathname(persona === "owner" ? DASHBOARD_PATH : TICKET_PATH);

      const context = await getDemoTourContext(ORG_SLUG);

      expect(context.persona).toBe(persona);
      expect(context.snapshot).toMatchObject({
        state: "OFF_SCRIPT",
        offScript: "role_lost",
        accessIssue: "role_lost",
        membershipRecovery: true,
        resumeStep: null,
      });
      expect(context.canResume).toBe(false);
      expect(context.resumeStep).toBeNull();
      expect(mocks.getTicketDetail).not.toHaveBeenCalled();
      expect(mocks.getStaffTicketDetail).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["membership_lost", null],
    ["role_lost", "agent"],
  ] as const)(
    "shows FREE with the access issue and cannot resume when free access is %s",
    async (issue, role) => {
      asPersona("customer");
      mocks.resolveOrganization.mockResolvedValue(
        role === null ? null : resolvedOrg(role),
      );
      setTourCookie(`free:${assignment.assignmentId}`);

      const context = await getDemoTourContext(ORG_SLUG);

      expect(context.tourCookieFree).toBe(true);
      expect(context.snapshot).toMatchObject({
        state: "FREE",
        offScript: null,
        accessIssue: issue,
        membershipRecovery: true,
        step: null,
        resumeStep: null,
      });
      expect(context.canResume).toBe(false);
      expect(context.resumeStep).toBeNull();
      expect(mocks.getTicketDetail).not.toHaveBeenCalled();
      expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    },
  );
});

describe("getDemoTourContext route parsing", () => {
  it.each([
    ["/demo/o/harbour-supply", true],
    ["/demo/o/harbour-supply/", true],
    ["/demo/o/harbour-supply/tickets/1046", false],
    ["/demo/o/harbour-supply/tickets/1046/", false],
    ["/demo/o/harbour-supply/tickets", false],
    ["/elsewhere", false],
    [null, false],
  ] as const)(
    "parses owner pathname %s as dashboard=%s",
    async (pathname, applicable) => {
      asPersona("owner");
      stubPathname(pathname);

      const context = await getDemoTourContext(ORG_SLUG);

      if (applicable) {
        expect(context.snapshot).toMatchObject({
          state: "GUIDE",
          step: "step4",
          anchorId: null,
          evidence: {
            history: "missing",
            conversation: "missing",
            note: "missing",
          },
        });
        expect(mocks.getStaffTicketDetail).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          1046,
        );
      } else {
        expect(context.snapshot).toMatchObject({
          state: "GUIDE",
          step: null,
          evidence: null,
        });
        expect(mocks.getStaffTicketDetail).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    ["/demo/o/harbour-supply/tickets/1046", true],
    ["/demo/o/harbour-supply/tickets/1046/", true],
    ["/demo/o/harbour-supply/tickets/1045", false],
    ["/demo/o/harbour-supply", false],
    ["/demo/o/harbour-supply/tickets/1046/extra", false],
    ["/demo/o/harbour-supply/tickets", false],
    [null, false],
  ] as const)(
    "parses customer pathname %s as mission ticket=%s",
    async (pathname, applicable) => {
      asPersona("customer");
      stubPathname(pathname);

      const context = await getDemoTourContext(ORG_SLUG);

      if (applicable) {
        expect(context.snapshot).toMatchObject({
          state: "GUIDE",
          step: "pre",
          anchorId: null,
        });
        expect(mocks.getTicketDetail).toHaveBeenCalledWith(
          expect.anything(),
          ORG_ID,
          1046,
        );
      } else {
        expect(context.snapshot).toMatchObject({
          state: "GUIDE",
          step: null,
          anchorId: null,
        });
        expect(mocks.getTicketDetail).not.toHaveBeenCalled();
      }
    },
  );
});

describe("getDemoTourContext tour cookie modes", () => {
  it("ignores an absent tour cookie and stays on the active guide", async () => {
    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.tourCookieFree).toBe(false);
    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      step: "pre",
      resumeStep: null,
    });
    expect(context.canResume).toBe(false);
    expect(context.resumeStep).toBeNull();
  });

  it("accepts a tour cookie bound to the assignment as free", async () => {
    setTourCookie(`free:${assignment.assignmentId}`);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.tourCookieFree).toBe(true);
    expect(context.tourCookieClear).toBe(false);
    expect(context.snapshot).toMatchObject({
      state: "FREE",
      step: null,
      resumeStep: "pre",
    });
    expect(context.canResume).toBe(true);
    expect(context.resumeStep).toBe("pre");
  });

  it.each([
    ["another assignment", "free:11111111-1111-4111-8111-111111111111"],
    ["malformed value", "resume"],
    ["empty value", ""],
  ])("ignores a stale tour cookie (%s) as not free", async (_label, value) => {
    setTourCookie(value);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.tourCookieFree).toBe(false);
    expect(context.tourCookieClear).toBe(true);
    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      step: "pre",
      resumeStep: null,
    });
    expect(context.canResume).toBe(false);
    expect(context.resumeStep).toBeNull();
  });
});

describe("getDemoTourContext customer and staff mission loading", () => {
  it("loads public messages only for customers and maps visibility public", async () => {
    const claims = asPersona("customer");
    mocks.listPublicMessages.mockResolvedValue(
      page([MAYA_1, MAYA_2, JORDAN_PUBLIC]),
    );

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "customer",
      step: "step3",
      anchorId: "maya-2",
      checklist: null,
      evidence: null,
    });
    expect(mocks.getTicketDetail).toHaveBeenCalledWith(claims, ORG_ID, 1046);
    expect(mocks.listPublicMessages).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      "ticket-1",
    );
    expect(mocks.listThreadMessages).not.toHaveBeenCalled();
    expect(mocks.listTicketEvents).not.toHaveBeenCalled();
    expect(mocks.getStaffTicketDetail).not.toHaveBeenCalled();
  });

  it("derives the customer step1 anchor from the second Maya public message", async () => {
    mocks.listPublicMessages.mockResolvedValue(page([MAYA_1, MAYA_2]));

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "customer",
      step: "step1",
      anchorId: "maya-2",
    });
  });

  it("loads thread messages and events for agents with internal visibility preserved", async () => {
    const claims = asPersona("agent");
    mocks.listThreadMessages.mockResolvedValue(
      page([
        threadMessage(
          "maya-1",
          "Maya Chen",
          "2026-12-20T10:00:00.000Z",
          "public",
        ),
        threadMessage(
          "maya-2",
          "Maya Chen",
          "2026-12-20T10:05:00.000Z",
          "public",
        ),
        threadMessage(
          "jordan-public",
          "Jordan Blake",
          "2026-12-20T10:10:00.000Z",
          "public",
        ),
        JORDAN_INTERNAL,
      ]),
    );
    mocks.listTicketEvents.mockResolvedValue([ASSIGNED_TO_JORDAN]);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "agent",
      step: "step2",
      anchorId: "maya-2",
      blockedByMaya: false,
      checklist: {
        assignedSelf: true,
        repliedPublicly: true,
        addedInternalNote: true,
      },
    });
    expect(mocks.getStaffTicketDetail).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      1046,
    );
    expect(mocks.listThreadMessages).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      "ticket-1",
    );
    expect(mocks.listTicketEvents).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      "ticket-1",
    );
    expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    expect(mocks.getTicketDetail).not.toHaveBeenCalled();
  });

  it("derives owner evidence from readable history and thread visibility", async () => {
    asPersona("owner");
    stubPathname(DASHBOARD_PATH);
    mocks.listThreadMessages.mockResolvedValue(
      page([
        threadMessage(
          "maya-1",
          "Maya Chen",
          "2026-12-20T10:00:00.000Z",
          "public",
        ),
        threadMessage(
          "maya-2",
          "Maya Chen",
          "2026-12-20T10:05:00.000Z",
          "public",
        ),
        threadMessage(
          "jordan-public",
          "Jordan Blake",
          "2026-12-20T10:10:00.000Z",
          "public",
        ),
        JORDAN_INTERNAL,
      ]),
    );
    mocks.listTicketEvents.mockResolvedValue([ASSIGNED_TO_JORDAN]);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "owner",
      step: "step4",
      anchorId: "maya-2",
      evidence: {
        history: "present",
        conversation: "present",
        note: "present",
      },
      missingEvidence: [],
    });
    expect(mocks.listThreadMessages).toHaveBeenCalledWith(
      expect.anything(),
      ORG_ID,
      "ticket-1",
    );
    expect(mocks.listTicketEvents).toHaveBeenCalledWith(
      expect.anything(),
      ORG_ID,
      "ticket-1",
    );
  });
});

describe("getDemoTourContext query failures degrade without throwing", () => {
  it("returns OFF_SCRIPT ticket_missing when customer ticket detail throws or is missing", async () => {
    for (const impl of [
      () => Promise.reject(new Error("ticket read failed")),
      () => Promise.resolve(null),
    ]) {
      mocks.getTicketDetail.mockImplementation(impl);

      const context = await getDemoTourContext(ORG_SLUG);

      expect(context.snapshot).toMatchObject({
        state: "OFF_SCRIPT",
        offScript: "ticket_missing",
        resumeStep: null,
      });
      expect(context.canResume).toBe(false);
      expect(context.resumeStep).toBeNull();
      expect(mocks.listPublicMessages).not.toHaveBeenCalled();
    }
  });

  it("returns OFF_SCRIPT ticket_missing when staff ticket detail throws or is missing", async () => {
    asPersona("agent");
    for (const impl of [
      () => Promise.reject(new Error("staff ticket read failed")),
      () => Promise.resolve(null),
    ]) {
      mocks.getStaffTicketDetail.mockImplementation(impl);

      const context = await getDemoTourContext(ORG_SLUG);

      expect(context.snapshot).toMatchObject({
        state: "OFF_SCRIPT",
        offScript: "ticket_missing",
        resumeStep: null,
      });
      expect(context.canResume).toBe(false);
      expect(context.resumeStep).toBeNull();
      expect(mocks.listThreadMessages).not.toHaveBeenCalled();
      expect(mocks.listTicketEvents).not.toHaveBeenCalled();
    }
  });

  it("returns null customer messages without throwing when public messages fail", async () => {
    mocks.listPublicMessages.mockRejectedValue(new Error("messages failed"));

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "customer",
      step: null,
      anchorId: null,
    });
  });

  it("degrades unreadable staff messages to null checks while keeping events", async () => {
    asPersona("agent");
    mocks.listThreadMessages.mockRejectedValue(new Error("messages failed"));
    mocks.listTicketEvents.mockResolvedValue([ASSIGNED_TO_JORDAN]);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "agent",
      step: "step2",
      checklist: {
        assignedSelf: true,
        repliedPublicly: null,
        addedInternalNote: null,
      },
    });
  });

  it("degrades unreadable staff events to unreadable owner history while keeping thread evidence", async () => {
    asPersona("owner");
    stubPathname(DASHBOARD_PATH);
    mocks.listThreadMessages.mockResolvedValue(
      page([
        threadMessage(
          "maya-1",
          "Maya Chen",
          "2026-12-20T10:00:00.000Z",
          "public",
        ),
        threadMessage(
          "maya-2",
          "Maya Chen",
          "2026-12-20T10:05:00.000Z",
          "public",
        ),
        threadMessage(
          "jordan-public",
          "Jordan Blake",
          "2026-12-20T10:10:00.000Z",
          "public",
        ),
        JORDAN_INTERNAL,
      ]),
    );
    mocks.listTicketEvents.mockRejectedValue(new Error("events failed"));

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "owner",
      step: "step4",
      evidence: {
        history: "unreadable",
        conversation: "present",
        note: "present",
      },
      missingEvidence: ["history"],
    });
  });

  it("marks all owner evidence unreadable when both staff queries fail", async () => {
    asPersona("owner");
    stubPathname(DASHBOARD_PATH);
    mocks.listThreadMessages.mockRejectedValue(new Error("messages failed"));
    mocks.listTicketEvents.mockRejectedValue(new Error("events failed"));

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      persona: "owner",
      step: "step4",
      evidence: {
        history: "unreadable",
        conversation: "unreadable",
        note: "unreadable",
      },
      missingEvidence: ["history", "conversation", "note"],
    });
  });
});

describe("getDemoTourContext mission ticket state and resume", () => {
  it("returns OFF_SCRIPT ticket_closed with resumeStep null for closed mission tickets", async () => {
    mocks.getTicketDetail.mockResolvedValue({
      ...customerTicket,
      status: "closed",
    });

    const customer = await getDemoTourContext(ORG_SLUG);
    expect(customer.snapshot).toMatchObject({
      state: "OFF_SCRIPT",
      offScript: "ticket_closed",
      resumeStep: null,
    });
    expect(customer.canResume).toBe(false);
    expect(customer.resumeStep).toBeNull();

    asPersona("agent");
    mocks.getStaffTicketDetail.mockResolvedValue({
      ...staffTicket,
      status: "closed",
    });
    const agent = await getDemoTourContext(ORG_SLUG);
    expect(agent.snapshot).toMatchObject({
      state: "OFF_SCRIPT",
      offScript: "ticket_closed",
      resumeStep: null,
    });
    expect(agent.canResume).toBe(false);
    expect(agent.resumeStep).toBeNull();
  });

  it("loads canonical guide data for FREE on a non-guide route with resumeStep but cannot resume", async () => {
    const claims = asPersona("customer");
    setTourCookie(`free:${assignment.assignmentId}`);
    stubPathname(`/demo/o/${ORG_SLUG}/tickets`);
    mocks.listPublicMessages.mockResolvedValue(page([MAYA_1, MAYA_2]));

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.tourCookieFree).toBe(true);
    expect(context.snapshot).toMatchObject({
      state: "FREE",
      step: null,
      resumeStep: null,
      anchorId: null,
    });
    expect(context.resumeStep).toBe("step1");
    expect(context.canResume).toBe(false);
    expect(mocks.getTicketDetail).toHaveBeenCalledWith(claims, ORG_ID, 1046);
    expect(mocks.listPublicMessages).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      "ticket-1",
    );
  });

  it("loads canonical owner dashboard resume from a non-guide ticket route", async () => {
    const claims = asPersona("owner");
    setTourCookie(`free:${assignment.assignmentId}`);
    stubPathname(TICKET_PATH);

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.snapshot).toMatchObject({
      state: "FREE",
      step: null,
      resumeStep: null,
    });
    expect(context.resumeStep).toBe("step4");
    expect(context.canResume).toBe(false);
    expect(mocks.getStaffTicketDetail).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      1046,
    );
    expect(mocks.listThreadMessages).toHaveBeenCalledWith(
      claims,
      ORG_ID,
      "ticket-1",
    );
  });

  it.each([
    ["customer", TICKET_PATH, "pre"],
    ["agent", TICKET_PATH, "step2"],
    ["owner", DASHBOARD_PATH, "step4"],
  ] as const)(
    "can resume FREE on the %s guide route with canonical resumeStep",
    async (persona, pathname, step) => {
      asPersona(persona);
      setTourCookie(`free:${assignment.assignmentId}`);
      stubPathname(pathname);

      const context = await getDemoTourContext(ORG_SLUG);

      expect(context.tourCookieFree).toBe(true);
      expect(context.snapshot).toMatchObject({
        state: "FREE",
        step: null,
        resumeStep: step,
      });
      expect(context.resumeStep).toBe(step);
      expect(context.canResume).toBe(true);
    },
  );

  it("does not resume when the tour cookie is not free on a guide route", async () => {
    mocks.listPublicMessages.mockResolvedValue(page([MAYA_1, MAYA_2]));

    const context = await getDemoTourContext(ORG_SLUG);

    expect(context.tourCookieFree).toBe(false);
    expect(context.snapshot).toMatchObject({
      state: "GUIDE",
      step: "step1",
      resumeStep: null,
    });
    expect(context.resumeStep).toBeNull();
    expect(context.canResume).toBe(false);
  });

  it("does not resume a free tour when the mission ticket is missing or closed", async () => {
    setTourCookie(`free:${assignment.assignmentId}`);
    mocks.getTicketDetail.mockResolvedValue(null);

    const missing = await getDemoTourContext(ORG_SLUG);
    expect(missing.snapshot).toMatchObject({
      state: "FREE",
      offScript: null,
      resumeStep: null,
    });
    expect(missing.resumeStep).toBeNull();
    expect(missing.canResume).toBe(false);

    mocks.getTicketDetail.mockResolvedValue({
      ...customerTicket,
      status: "closed",
    });
    const closed = await getDemoTourContext(ORG_SLUG);
    expect(closed.snapshot).toMatchObject({
      state: "FREE",
      offScript: null,
      resumeStep: null,
    });
    expect(closed.resumeStep).toBeNull();
    expect(closed.canResume).toBe(false);
  });

  it("derives remainingSeconds from the earliest server-side expiry and clamps at zero", async () => {
    expect((await getDemoTourContext(ORG_SLUG)).remainingSeconds).toBe(3600);

    mocks.getDemoRequestContext.mockResolvedValue({
      ...demoContextFor("customer"),
      assignment: {
        ...assignment,
        idleExpiresAt: "2026-12-25T23:30:00.000Z",
      },
    });
    expect((await getDemoTourContext(ORG_SLUG)).remainingSeconds).toBe(7200);

    setNow("2026-12-25T23:00:05.000Z");
    expect((await getDemoTourContext(ORG_SLUG)).remainingSeconds).toBe(0);
  });
});
