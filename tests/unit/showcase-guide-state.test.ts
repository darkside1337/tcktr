import { describe, expect, it } from "vitest";

import {
  applyQueryTourFree,
  buildTourSnapshot,
  compareGuideRows,
  deriveTourAnchor,
  type GuideAuthor,
  type GuideEvent,
  type GuidePersona,
  type GuideThreadMessage,
  type OffScriptReason,
  type TourSnapshotInput,
  type TourTicketState,
} from "@/features/demo/components/guide-state";

const mayaAuthor: GuideAuthor = {
  displayName: "Maya Chen",
  isDeleted: false,
};
const jordanAuthor: GuideAuthor = {
  displayName: "Jordan Blake",
  isDeleted: false,
};

function threadMessage(
  id: string,
  createdAt: string,
  author: GuideAuthor,
  visibility = "public",
): GuideThreadMessage {
  return { id, createdAt, author, visibility };
}

const mayaSeed = threadMessage("m1", "2026-03-01T09:00:00.000Z", mayaAuthor);
const jordanSeed = threadMessage(
  "m2",
  "2026-03-01T09:01:00.000Z",
  jordanAuthor,
);
const mayaReply = threadMessage("m3", "2026-03-01T09:02:00.000Z", mayaAuthor);
const jordanReply = threadMessage(
  "m4",
  "2026-03-01T09:03:00.000Z",
  jordanAuthor,
);
const jordanNote = threadMessage(
  "m5",
  "2026-03-01T09:04:00.000Z",
  jordanAuthor,
  "internal",
);

const createdEvent: GuideEvent = {
  id: "e1",
  createdAt: "2026-03-01T08:59:00.000Z",
  eventType: "ticket.created",
  actor: { kind: "user", name: "Maya Chen" },
  assigneeNames: { from: null, to: { kind: "user", name: "Jordan Blake" } },
};
const assignedEvent: GuideEvent = {
  id: "e2",
  createdAt: "2026-03-01T09:00:30.000Z",
  eventType: "ticket.assigned",
  actor: { kind: "system" },
  assigneeNames: {
    from: { kind: "user", name: "Maya Chen" },
    to: { kind: "user", name: "Jordan Blake" },
  },
};

function snapshotInput(
  persona: GuidePersona,
  overrides: Partial<TourSnapshotInput> = {},
): TourSnapshotInput {
  return {
    persona,
    assignmentStatus: "active",
    tourFree: false,
    access: "ok",
    route:
      persona === "owner"
        ? { kind: "dashboard" }
        : { kind: "ticket", ticketNumber: 1046 },
    missionTicket: { number: 1046, status: "open", composerAvailable: true },
    messages: [mayaSeed, jordanSeed, mayaReply, jordanReply, jordanNote],
    events: [createdEvent, assignedEvent],
    ...overrides,
  };
}

describe("compareGuideRows and deriveTourAnchor", () => {
  it("orders by parsed createdAt then alphabetically by id", () => {
    const earlier = { id: "b", createdAt: "2026-03-01T09:00:00.000Z" };
    const later = { id: "a", createdAt: "2026-03-01T09:01:00.000Z" };
    expect(compareGuideRows(earlier, later)).toBe(-1);
    expect(compareGuideRows(later, earlier)).toBe(1);

    const sameTimeLow = { id: "a", createdAt: "2026-03-01T09:00:00.000Z" };
    const sameTimeHigh = { id: "b", createdAt: "2026-03-01T09:00:00.000Z" };
    expect(compareGuideRows(sameTimeLow, sameTimeHigh)).toBe(-1);
    expect(compareGuideRows(sameTimeHigh, sameTimeLow)).toBe(1);
    expect(compareGuideRows(sameTimeLow, { ...sameTimeLow })).toBe(0);
  });

  it("treats non-finite timestamps as 0", () => {
    const invalid = { id: "a", createdAt: "not-a-date" };
    const epochLowId = { id: "b", createdAt: "1970-01-01T00:00:00.000Z" };
    const epochHighId = { id: "0", createdAt: "1970-01-01T00:00:00.000Z" };
    expect(compareGuideRows(invalid, epochLowId)).toBe(-1);
    expect(compareGuideRows(invalid, epochHighId)).toBe(1);
    expect(
      compareGuideRows(invalid, {
        id: "a",
        createdAt: "2026-03-01T09:00:00.000Z",
      }),
    ).toBe(-1);
  });

  it("returns the second non-deleted Maya public message, sorted deterministically", () => {
    expect(deriveTourAnchor([])).toBeNull();
    expect(deriveTourAnchor([mayaSeed])).toBeNull();
    expect(deriveTourAnchor([mayaReply, mayaSeed])?.id).toBe("m3");
    expect(deriveTourAnchor([mayaSeed, jordanSeed, mayaReply])?.id).toBe("m3");
  });

  it("ignores deleted or non-public Maya messages and breaks equal-time ties by id", () => {
    const deletedMaya = threadMessage("m0", "2026-03-01T08:58:00.000Z", {
      ...mayaAuthor,
      isDeleted: true,
    });
    const internalMaya = threadMessage(
      "m2b",
      "2026-03-01T09:01:30.000Z",
      mayaAuthor,
      "internal",
    );
    expect(
      deriveTourAnchor([
        deletedMaya,
        internalMaya,
        mayaSeed,
        jordanSeed,
        mayaReply,
      ])?.id,
    ).toBe("m3");

    const tieA = threadMessage(
      "reply-a",
      "2026-03-01T09:02:00.000Z",
      mayaAuthor,
    );
    const tieB = threadMessage(
      "reply-b",
      "2026-03-01T09:02:00.000Z",
      mayaAuthor,
    );
    expect(deriveTourAnchor([mayaSeed, tieB, tieA])?.id).toBe("reply-a");
    expect(deriveTourAnchor([tieB, tieA])?.id).toBe("reply-b");
  });
});

describe("customer guide steps", () => {
  it("shows PRE before Maya's tour reply exists", () => {
    const snapshot = buildTourSnapshot(
      snapshotInput("customer", { messages: [mayaSeed, jordanSeed] }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      persona: "customer",
      step: "pre",
      resumeStep: null,
      offScript: null,
      membershipRecovery: false,
      accessIssue: null,
      anchorId: null,
      blockedByMaya: false,
      checklist: null,
      evidence: null,
      missingEvidence: [],
    });
  });

  it("shows S1 after Maya's tour reply without a newer Jordan public reply", () => {
    const snapshot = buildTourSnapshot(
      snapshotInput("customer", {
        messages: [mayaSeed, jordanSeed, mayaReply],
      }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step1",
      anchorId: "m3",
      blockedByMaya: false,
      checklist: null,
      evidence: null,
    });
  });

  it("shows S3 after a Jordan public reply newer than Maya's tour reply", () => {
    const snapshot = buildTourSnapshot(snapshotInput("customer"));
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step3",
      anchorId: "m3",
      blockedByMaya: false,
      checklist: null,
      evidence: null,
    });
  });

  it("is Jordan-first: an older or pre-anchor reply never advances PRE or S1", () => {
    const jordanEarly = threadMessage(
      "m2c",
      "2026-03-01T09:01:30.000Z",
      jordanAuthor,
    );
    const beforeMaya = buildTourSnapshot(
      snapshotInput("customer", {
        messages: [mayaSeed, jordanSeed, jordanEarly],
      }),
    );
    expect(beforeMaya).toMatchObject({
      state: "GUIDE",
      step: "pre",
      anchorId: null,
    });

    const afterMaya = buildTourSnapshot(
      snapshotInput("customer", {
        messages: [mayaSeed, jordanSeed, jordanEarly, mayaReply],
      }),
    );
    expect(afterMaya).toMatchObject({
      state: "GUIDE",
      step: "step1",
      anchorId: "m3",
    });
  });

  it("ignores deleted Jordan authors and non-public Jordan messages for S3", () => {
    const deletedJordan = threadMessage("m4d", "2026-03-01T09:03:00.000Z", {
      ...jordanAuthor,
      isDeleted: true,
    });
    const internalJordan = threadMessage(
      "m4i",
      "2026-03-01T09:03:30.000Z",
      jordanAuthor,
      "internal",
    );
    const snapshot = buildTourSnapshot(
      snapshotInput("customer", {
        messages: [
          mayaSeed,
          jordanSeed,
          mayaReply,
          deletedJordan,
          internalJordan,
        ],
      }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step1",
      anchorId: "m3",
    });
  });

  it("orders equal timestamps by id before evaluating newer replies", () => {
    const firstMayaReply = threadMessage(
      "reply-a",
      "2026-03-01T09:02:00.000Z",
      mayaAuthor,
    );
    const secondMayaReply = threadMessage(
      "reply-b",
      "2026-03-01T09:02:00.000Z",
      mayaAuthor,
    );
    const lowerJordanReply = threadMessage(
      "reply-0",
      "2026-03-01T09:02:00.000Z",
      jordanAuthor,
    );
    const lowerTie = buildTourSnapshot(
      snapshotInput("customer", {
        messages: [
          mayaSeed,
          jordanSeed,
          firstMayaReply,
          secondMayaReply,
          lowerJordanReply,
        ],
      }),
    );
    expect(lowerTie).toMatchObject({
      state: "GUIDE",
      step: "step1",
      anchorId: "reply-a",
    });

    const higherJordanReply = threadMessage(
      "reply-z",
      "2026-03-01T09:02:00.000Z",
      jordanAuthor,
    );
    const higherTie = buildTourSnapshot(
      snapshotInput("customer", {
        messages: [
          mayaSeed,
          jordanSeed,
          firstMayaReply,
          secondMayaReply,
          higherJordanReply,
        ],
      }),
    );
    expect(higherTie).toMatchObject({
      state: "GUIDE",
      step: "step3",
      anchorId: "reply-a",
    });
  });
});

describe("agent checklist", () => {
  it("reports pending items false and blocks on a missing Maya anchor", () => {
    const snapshot = buildTourSnapshot(
      snapshotInput("agent", {
        messages: [mayaSeed, jordanSeed],
        events: [createdEvent],
      }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step2",
      anchorId: null,
      blockedByMaya: true,
      checklist: {
        assignedSelf: false,
        repliedPublicly: false,
        addedInternalNote: false,
      },
      evidence: null,
      missingEvidence: [],
    });
  });

  it("reports completed checklist from real assignment, reply and note rows", () => {
    const snapshot = buildTourSnapshot(snapshotInput("agent"));
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step2",
      anchorId: "m3",
      blockedByMaya: false,
      checklist: {
        assignedSelf: true,
        repliedPublicly: true,
        addedInternalNote: true,
      },
      evidence: null,
      missingEvidence: [],
    });
  });

  it("requires assignment event type, user target and a reply newer than the anchor", () => {
    const assignmentToMaya: GuideEvent = {
      ...assignedEvent,
      id: "e3",
      assigneeNames: { from: null, to: { kind: "user", name: "Maya Chen" } },
    };
    const assignmentToGroup: GuideEvent = {
      ...assignedEvent,
      id: "e4",
      assigneeNames: {
        from: null,
        to: { kind: "group", name: "Jordan Blake" },
      },
    };
    const jordanBeforeAnchor = threadMessage(
      "m2c",
      "2026-03-01T09:01:30.000Z",
      jordanAuthor,
    );
    const snapshot = buildTourSnapshot(
      snapshotInput("agent", {
        messages: [mayaSeed, jordanSeed, jordanBeforeAnchor, mayaReply],
        events: [createdEvent, assignmentToMaya, assignmentToGroup],
      }),
    );
    expect(snapshot.checklist).toEqual({
      assignedSelf: false,
      repliedPublicly: false,
      addedInternalNote: false,
    });
    expect(snapshot.blockedByMaya).toBe(false);
  });

  it("keeps pending checklist state visible when Jordan acts before Maya replies", () => {
    const jordanEarly = threadMessage(
      "m2c",
      "2026-03-01T09:01:30.000Z",
      jordanAuthor,
    );
    const jordanEarlyNote = threadMessage(
      "m2n",
      "2026-03-01T09:01:40.000Z",
      jordanAuthor,
      "internal",
    );
    const snapshot = buildTourSnapshot(
      snapshotInput("agent", {
        messages: [mayaSeed, jordanSeed, jordanEarly, jordanEarlyNote],
      }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step2",
      anchorId: null,
      blockedByMaya: true,
      checklist: {
        assignedSelf: true,
        repliedPublicly: false,
        addedInternalNote: true,
      },
    });
  });
});

describe("owner evidence", () => {
  it("is ready only with assignment, public reply and internal note", () => {
    const snapshot = buildTourSnapshot(snapshotInput("owner"));
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step4",
      anchorId: "m3",
      blockedByMaya: false,
      checklist: null,
      evidence: {
        history: "present",
        conversation: "present",
        note: "present",
      },
      missingEvidence: [],
    });
  });

  it("allows S3 without an internal note while owner is missing only the note", () => {
    const messagesWithoutNote = [mayaSeed, jordanSeed, mayaReply, jordanReply];
    const customer = buildTourSnapshot(
      snapshotInput("customer", { messages: messagesWithoutNote }),
    );
    expect(customer).toMatchObject({ state: "GUIDE", step: "step3" });

    const owner = buildTourSnapshot(
      snapshotInput("owner", { messages: messagesWithoutNote }),
    );
    expect(owner).toMatchObject({
      state: "GUIDE",
      step: "step4",
      evidence: {
        history: "present",
        conversation: "present",
        note: "missing",
      },
      missingEvidence: ["note"],
    });
  });

  it("gives early Priya next-step guidance with ordered missing evidence", () => {
    const snapshot = buildTourSnapshot(
      snapshotInput("owner", {
        messages: [mayaSeed, jordanSeed],
        events: [createdEvent],
      }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: "step4",
      anchorId: null,
      evidence: {
        history: "missing",
        conversation: "missing",
        note: "missing",
      },
      missingEvidence: ["history", "conversation", "note"],
    });
  });

  it("ignores deleted notes and pre-anchor public replies", () => {
    const jordanBeforeAnchor = threadMessage(
      "m2c",
      "2026-03-01T09:01:30.000Z",
      jordanAuthor,
    );
    const deletedNote = threadMessage(
      "m5d",
      "2026-03-01T09:05:00.000Z",
      { ...jordanAuthor, isDeleted: true },
      "internal",
    );
    const snapshot = buildTourSnapshot(
      snapshotInput("owner", {
        messages: [
          mayaSeed,
          jordanSeed,
          jordanBeforeAnchor,
          mayaReply,
          deletedNote,
        ],
        events: [createdEvent],
      }),
    );
    expect(snapshot).toMatchObject({
      evidence: {
        history: "missing",
        conversation: "missing",
        note: "missing",
      },
      missingEvidence: ["history", "conversation", "note"],
    });
  });
});

describe("unreadable inputs", () => {
  it("uses null for unreadable checklist fields, never false", () => {
    const bothNull = buildTourSnapshot(
      snapshotInput("agent", { messages: null, events: null }),
    );
    expect(bothNull.checklist).toEqual({
      assignedSelf: null,
      repliedPublicly: null,
      addedInternalNote: null,
    });
    expect(bothNull.blockedByMaya).toBe(true);
    expect(bothNull.anchorId).toBeNull();

    const messagesOnly = buildTourSnapshot(
      snapshotInput("agent", { events: null }),
    );
    expect(messagesOnly.checklist).toEqual({
      assignedSelf: null,
      repliedPublicly: true,
      addedInternalNote: true,
    });

    const eventsOnly = buildTourSnapshot(
      snapshotInput("agent", { messages: null }),
    );
    expect(eventsOnly.checklist).toEqual({
      assignedSelf: true,
      repliedPublicly: null,
      addedInternalNote: null,
    });
  });

  it("uses unreadable evidence statuses and lists them as missing, never false", () => {
    const noRows = buildTourSnapshot(
      snapshotInput("owner", { messages: null, events: null }),
    );
    expect(noRows.evidence).toEqual({
      history: "unreadable",
      conversation: "unreadable",
      note: "unreadable",
    });
    expect(noRows.missingEvidence).toEqual(["history", "conversation", "note"]);
    expect(noRows.anchorId).toBeNull();

    const eventsOnly = buildTourSnapshot(
      snapshotInput("owner", { messages: null }),
    );
    expect(eventsOnly.evidence).toEqual({
      history: "present",
      conversation: "unreadable",
      note: "unreadable",
    });
    expect(eventsOnly.missingEvidence).toEqual(["conversation", "note"]);

    const messagesOnly = buildTourSnapshot(
      snapshotInput("owner", { events: null }),
    );
    expect(messagesOnly.evidence).toEqual({
      history: "unreadable",
      conversation: "present",
      note: "present",
    });
    expect(messagesOnly.missingEvidence).toEqual(["history"]);
  });

  it("leaves the customer step null when messages are unreadable", () => {
    const snapshot = buildTourSnapshot(
      snapshotInput("customer", { messages: null }),
    );
    expect(snapshot).toMatchObject({
      state: "GUIDE",
      step: null,
      anchorId: null,
    });
  });
});

describe("precedence and FREE/OFF_SCRIPT states", () => {
  it("EXPIRED wins over FREE, OFF_SCRIPT and GUIDE with an empty snapshot", () => {
    for (const assignmentStatus of ["expired", "none", "disabled"] as const) {
      const snapshot = buildTourSnapshot(
        snapshotInput("customer", {
          assignmentStatus,
          tourFree: true,
          access: "membership_lost",
        }),
      );
      expect(snapshot).toEqual({
        state: "EXPIRED",
        persona: "customer",
        step: null,
        resumeStep: null,
        offScript: null,
        membershipRecovery: false,
        accessIssue: null,
        anchorId: null,
        blockedByMaya: false,
        checklist: null,
        evidence: null,
        missingEvidence: [],
      });
    }
  });

  it("access issues show membershipRecovery and beat GUIDE; FREE beats OFF_SCRIPT", () => {
    for (const access of ["membership_lost", "role_lost"] as const) {
      const offScript = buildTourSnapshot(snapshotInput("agent", { access }));
      expect(offScript).toMatchObject({
        state: "OFF_SCRIPT",
        offScript: access,
        membershipRecovery: true,
        accessIssue: access,
        step: null,
        resumeStep: null,
        anchorId: null,
        blockedByMaya: false,
        checklist: null,
        evidence: null,
        missingEvidence: [],
      });

      const free = buildTourSnapshot(
        snapshotInput("agent", { access, tourFree: true }),
      );
      expect(free).toMatchObject({
        state: "FREE",
        offScript: null,
        membershipRecovery: true,
        accessIssue: access,
        step: null,
        resumeStep: null,
        anchorId: null,
        blockedByMaya: false,
        checklist: null,
        evidence: null,
        missingEvidence: [],
      });
    }
  });

  it("OFF_SCRIPT covers missing, closed and composer-unavailable mission tickets in order", () => {
    const cases: readonly [TourTicketState, OffScriptReason][] = [
      [null, "ticket_missing"],
      [
        { number: 1046, status: "closed", composerAvailable: true },
        "ticket_closed",
      ],
      [
        { number: 1046, status: "open", composerAvailable: false },
        "composer_unavailable",
      ],
      [
        { number: 1046, status: "closed", composerAvailable: false },
        "ticket_closed",
      ],
    ];
    for (const [missionTicket, reason] of cases) {
      const snapshot = buildTourSnapshot(
        snapshotInput("customer", { missionTicket }),
      );
      expect(snapshot).toMatchObject({
        state: "OFF_SCRIPT",
        offScript: reason,
        step: null,
        resumeStep: null,
        anchorId: null,
        blockedByMaya: false,
        checklist: null,
        evidence: null,
        missingEvidence: [],
        membershipRecovery: false,
        accessIssue: null,
      });
    }
  });

  it("FREE resumes the step that would otherwise show for the same open ticket", () => {
    const cases: readonly [
      GuidePersona,
      readonly GuideThreadMessage[],
      string,
    ][] = [
      ["customer", [mayaSeed, jordanSeed], "pre"],
      ["customer", [mayaSeed, jordanSeed, mayaReply], "step1"],
      ["customer", [mayaSeed, jordanSeed, mayaReply, jordanReply], "step3"],
      ["agent", [mayaSeed, jordanSeed], "step2"],
      ["owner", [mayaSeed, jordanSeed], "step4"],
    ];
    for (const [persona, messages, expected] of cases) {
      const snapshot = buildTourSnapshot(
        snapshotInput(persona, { tourFree: true, messages }),
      );
      expect(snapshot).toMatchObject({
        state: "FREE",
        persona,
        step: null,
        resumeStep: expected,
        offScript: null,
        membershipRecovery: false,
        accessIssue: null,
        anchorId: null,
        blockedByMaya: false,
        checklist: null,
        evidence: null,
        missingEvidence: [],
      });
    }

    const unreadable = buildTourSnapshot(
      snapshotInput("customer", { tourFree: true, messages: null }),
    );
    expect(unreadable).toMatchObject({
      state: "FREE",
      step: null,
      resumeStep: null,
    });
  });

  it("FREE beats closed/missing/composer-unavailable tickets with no resume step", () => {
    const cases: readonly TourTicketState[] = [
      null,
      { number: 1046, status: "closed", composerAvailable: true },
      { number: 1046, status: "open", composerAvailable: false },
    ];
    for (const missionTicket of cases) {
      const snapshot = buildTourSnapshot(
        snapshotInput("customer", { tourFree: true, missionTicket }),
      );
      expect(snapshot).toMatchObject({
        state: "FREE",
        offScript: null,
        step: null,
        resumeStep: null,
        membershipRecovery: false,
        accessIssue: null,
      });
    }
  });
});

describe("route applicability", () => {
  it("requires the mission ticket for customer/agent and the dashboard for owner", () => {
    const routeSnapshots = [
      buildTourSnapshot(
        snapshotInput("customer", {
          route: { kind: "ticket", ticketNumber: 999 },
        }),
      ),
      buildTourSnapshot(
        snapshotInput("customer", { route: { kind: "dashboard" } }),
      ),
      buildTourSnapshot(snapshotInput("agent", { route: { kind: "other" } })),
      buildTourSnapshot(
        snapshotInput("owner", {
          route: { kind: "ticket", ticketNumber: 1046 },
        }),
      ),
      buildTourSnapshot(snapshotInput("owner", { route: { kind: "other" } })),
    ];
    for (const snapshot of routeSnapshots) {
      expect(snapshot).toMatchObject({
        state: "GUIDE",
        step: null,
        resumeStep: null,
        offScript: null,
        membershipRecovery: false,
        accessIssue: null,
        anchorId: null,
        blockedByMaya: false,
        checklist: null,
        evidence: null,
        missingEvidence: [],
      });
    }
  });

  it("never offers Resume on non-applicable routes and honors FREE there", () => {
    const customerFree = buildTourSnapshot(
      snapshotInput("customer", {
        route: { kind: "dashboard" },
        tourFree: true,
      }),
    );
    expect(customerFree).toMatchObject({
      state: "FREE",
      resumeStep: null,
      membershipRecovery: false,
      accessIssue: null,
    });

    const ownerTicketFree = buildTourSnapshot(
      snapshotInput("owner", {
        route: { kind: "ticket", ticketNumber: 1046 },
        tourFree: true,
      }),
    );
    expect(ownerTicketFree).toMatchObject({
      state: "FREE",
      resumeStep: null,
    });

    const customerOtherTicketFree = buildTourSnapshot(
      snapshotInput("customer", {
        route: { kind: "ticket", ticketNumber: 999 },
        tourFree: true,
      }),
    );
    expect(customerOtherTicketFree).toMatchObject({
      state: "FREE",
      resumeStep: null,
    });
  });

  it("shows guides on the applicable route for every persona", () => {
    expect(
      buildTourSnapshot(
        snapshotInput("customer", { messages: [mayaSeed, jordanSeed] }),
      ).step,
    ).toBe("pre");
    expect(buildTourSnapshot(snapshotInput("agent")).step).toBe("step2");
    expect(buildTourSnapshot(snapshotInput("owner")).step).toBe("step4");
  });
});

describe("applyQueryTourFree", () => {
  it("returns EXPIRED snapshots untouched", () => {
    const expired = buildTourSnapshot(
      snapshotInput("customer", { assignmentStatus: "expired" }),
    );
    expect(applyQueryTourFree(expired)).toBe(expired);
    expect(applyQueryTourFree(expired).state).toBe("EXPIRED");
  });

  it("converts GUIDE, OFF_SCRIPT and FREE to FREE while preserving the rest", () => {
    const guide = buildTourSnapshot(snapshotInput("owner"));
    expect(applyQueryTourFree(guide)).toEqual({
      ...guide,
      state: "FREE",
      step: null,
      offScript: null,
    });

    const offScript = buildTourSnapshot(
      snapshotInput("customer", { missionTicket: null }),
    );
    expect(applyQueryTourFree(offScript)).toMatchObject({
      state: "FREE",
      step: null,
      offScript: null,
      persona: "customer",
      resumeStep: null,
    });

    const free = buildTourSnapshot(
      snapshotInput("customer", {
        tourFree: true,
        messages: [mayaSeed, jordanSeed, mayaReply],
      }),
    );
    expect(applyQueryTourFree(free)).toEqual(free);
    expect(applyQueryTourFree(free).resumeStep).toBe("step1");
  });

  it("preserves membershipRecovery and accessIssue", () => {
    const recovery = buildTourSnapshot(
      snapshotInput("agent", { access: "role_lost", tourFree: true }),
    );
    expect(applyQueryTourFree(recovery)).toMatchObject({
      state: "FREE",
      membershipRecovery: true,
      accessIssue: "role_lost",
      step: null,
      offScript: null,
    });
  });
});
