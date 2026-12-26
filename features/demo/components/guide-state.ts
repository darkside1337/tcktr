import {
  DEMO_MISSION_TICKET,
  DEMO_PEOPLE,
  type DemoPersonaKey,
} from "@/features/demo/domain";

export type GuideAuthor = {
  readonly displayName: string;
  readonly isDeleted?: boolean;
};
export type GuidePublicMessage = {
  readonly id: string;
  readonly createdAt: string;
  readonly author: GuideAuthor;
};
export type GuideThreadMessage = GuidePublicMessage & {
  readonly visibility: string;
};
export type GuideEventPerson = {
  readonly kind: string;
  readonly name?: string;
};
export type GuideEvent = {
  readonly id: string;
  readonly createdAt: string;
  readonly eventType: string;
  readonly actor?: GuideEventPerson;
  readonly assigneeNames?: {
    readonly from: GuideEventPerson | null;
    readonly to: GuideEventPerson | null;
  };
};
export type GuidePersona = DemoPersonaKey;
export type StaffGuideChecklist = {
  readonly assignedSelf: boolean | null;
  readonly repliedPublicly: boolean | null;
  readonly addedInternalNote: boolean | null;
};
export type EvidenceStatus = "present" | "missing" | "unreadable";
export type OwnerEvidenceKey = "history" | "conversation" | "note";
export type OwnerEvidence = Record<OwnerEvidenceKey, EvidenceStatus>;
export type TourStep = "pre" | "step1" | "step2" | "step3" | "step4";
export type TourDisplayState = "EXPIRED" | "FREE" | "OFF_SCRIPT" | "GUIDE";
export type OffScriptReason =
  | "membership_lost"
  | "role_lost"
  | "ticket_missing"
  | "ticket_closed"
  | "composer_unavailable";
export type TourAccessIssue = "membership_lost" | "role_lost";
export type TourRoute =
  | { readonly kind: "dashboard" }
  | { readonly kind: "ticket"; readonly ticketNumber: number }
  | { readonly kind: "other" };
export type TourTicketState = {
  readonly number: number;
  readonly status: string;
  readonly composerAvailable: boolean;
} | null;
export type TourSnapshotInput = {
  readonly persona: GuidePersona;
  readonly assignmentStatus: "active" | "expired" | "none" | "disabled";
  readonly tourFree: boolean;
  readonly access: "ok" | TourAccessIssue;
  readonly route: TourRoute;
  readonly missionTicket: TourTicketState;
  readonly messages: readonly GuideThreadMessage[] | null;
  readonly events: readonly GuideEvent[] | null;
};
export type TourSnapshot = {
  readonly state: TourDisplayState;
  readonly persona: GuidePersona;
  readonly step: TourStep | null;
  readonly resumeStep: TourStep | null;
  readonly offScript: OffScriptReason | null;
  readonly membershipRecovery: boolean;
  readonly accessIssue: TourAccessIssue | null;
  readonly anchorId: string | null;
  readonly blockedByMaya: boolean;
  readonly checklist: StaffGuideChecklist | null;
  readonly evidence: OwnerEvidence | null;
  readonly missingEvidence: readonly OwnerEvidenceKey[];
};

const MAYA = DEMO_PEOPLE.customer.name;
const JORDAN = DEMO_PEOPLE.agent.name;
const OWNER_EVIDENCE_KEYS: readonly OwnerEvidenceKey[] = [
  "history",
  "conversation",
  "note",
];

function timestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function compareGuideRows(
  a: Pick<GuidePublicMessage, "id" | "createdAt">,
  b: Pick<GuidePublicMessage, "id" | "createdAt">,
): number {
  const delta = timestamp(a.createdAt) - timestamp(b.createdAt);
  if (delta !== 0) return delta < 0 ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function isLiveAuthor(author: GuideAuthor, displayName: string): boolean {
  return author.isDeleted !== true && author.displayName === displayName;
}

function isPublicMessage(message: GuidePublicMessage): boolean {
  const visibility = (message as { readonly visibility?: string }).visibility;
  return visibility === undefined || visibility === "public";
}

export function deriveTourAnchor(
  messages: readonly GuidePublicMessage[],
): GuidePublicMessage | null {
  const mayaMessages = messages
    .filter(
      (message) =>
        isLiveAuthor(message.author, MAYA) && isPublicMessage(message),
    )
    .sort(compareGuideRows);
  return mayaMessages[1] ?? null;
}

function hasNewerJordanPublicReply(
  messages: readonly GuideThreadMessage[],
  anchor: GuidePublicMessage | null,
): boolean {
  if (anchor === null) return false;
  return messages.some(
    (message) =>
      message.visibility === "public" &&
      isLiveAuthor(message.author, JORDAN) &&
      compareGuideRows(message, anchor) > 0,
  );
}

function isAssignedToJordan(event: GuideEvent): boolean {
  const target = event.assigneeNames?.to;
  return (
    event.eventType === "ticket.assigned" &&
    target?.kind === "user" &&
    target.name === JORDAN
  );
}

function deriveAssignedSelf(
  events: readonly GuideEvent[] | null,
): boolean | null {
  if (events === null) return null;
  return events.some(isAssignedToJordan);
}

function deriveAddedInternalNote(
  messages: readonly GuideThreadMessage[] | null,
): boolean | null {
  if (messages === null) return null;
  return messages.some(
    (message) =>
      message.visibility === "internal" && isLiveAuthor(message.author, JORDAN),
  );
}

function deriveRepliedPublicly(
  messages: readonly GuideThreadMessage[] | null,
  anchor: GuidePublicMessage | null,
): boolean | null {
  if (messages === null) return null;
  return hasNewerJordanPublicReply(messages, anchor);
}

function buildChecklist(
  messages: readonly GuideThreadMessage[] | null,
  events: readonly GuideEvent[] | null,
  anchor: GuidePublicMessage | null,
): StaffGuideChecklist {
  return {
    assignedSelf: deriveAssignedSelf(events),
    repliedPublicly: deriveRepliedPublicly(messages, anchor),
    addedInternalNote: deriveAddedInternalNote(messages),
  };
}

function evidenceStatus(
  readable: boolean,
  present: boolean | null,
): EvidenceStatus {
  if (!readable) return "unreadable";
  return present ? "present" : "missing";
}

function buildEvidence(
  messages: readonly GuideThreadMessage[] | null,
  events: readonly GuideEvent[] | null,
  anchor: GuidePublicMessage | null,
): OwnerEvidence {
  return {
    history: evidenceStatus(events !== null, deriveAssignedSelf(events)),
    conversation: evidenceStatus(
      messages !== null,
      deriveRepliedPublicly(messages, anchor),
    ),
    note: evidenceStatus(messages !== null, deriveAddedInternalNote(messages)),
  };
}

function missingEvidenceFor(
  evidence: OwnerEvidence | null,
): readonly OwnerEvidenceKey[] {
  if (evidence === null) return [];
  return OWNER_EVIDENCE_KEYS.filter((key) => evidence[key] !== "present");
}

function isApplicableRoute(persona: GuidePersona, route: TourRoute): boolean {
  if (persona === "owner") return route.kind === "dashboard";
  return (
    route.kind === "ticket" && route.ticketNumber === DEMO_MISSION_TICKET.number
  );
}

function baseSnapshot(
  persona: GuidePersona,
  state: TourDisplayState,
): TourSnapshot {
  return {
    state,
    persona,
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
  };
}

function resolveApplicable(input: TourSnapshotInput): TourSnapshot {
  const { persona, missionTicket } = input;

  const offScriptReason: OffScriptReason | null =
    missionTicket === null
      ? "ticket_missing"
      : missionTicket.status === "closed"
        ? "ticket_closed"
        : !missionTicket.composerAvailable
          ? "composer_unavailable"
          : null;

  if (offScriptReason !== null) {
    return {
      ...baseSnapshot(persona, "OFF_SCRIPT"),
      offScript: offScriptReason,
    };
  }

  const anchor =
    input.messages === null ? null : deriveTourAnchor(input.messages);
  const anchorId = anchor?.id ?? null;

  if (persona === "customer") {
    let step: TourStep | null;
    if (input.messages === null) {
      step = null;
    } else if (anchor === null) {
      step = "pre";
    } else if (hasNewerJordanPublicReply(input.messages, anchor)) {
      step = "step3";
    } else {
      step = "step1";
    }
    return {
      ...baseSnapshot(persona, "GUIDE"),
      step,
      anchorId,
    };
  }

  if (persona === "agent") {
    return {
      ...baseSnapshot(persona, "GUIDE"),
      step: "step2",
      anchorId,
      blockedByMaya: anchorId === null,
      checklist: buildChecklist(input.messages, input.events, anchor),
    };
  }

  const evidence = buildEvidence(input.messages, input.events, anchor);
  return {
    ...baseSnapshot(persona, "GUIDE"),
    step: "step4",
    anchorId,
    evidence,
    missingEvidence: missingEvidenceFor(evidence),
  };
}

export function buildTourSnapshot(input: TourSnapshotInput): TourSnapshot {
  if (input.assignmentStatus !== "active") {
    return baseSnapshot(input.persona, "EXPIRED");
  }

  if (input.access !== "ok") {
    return {
      ...baseSnapshot(input.persona, input.tourFree ? "FREE" : "OFF_SCRIPT"),
      offScript: input.tourFree ? null : input.access,
      membershipRecovery: true,
      accessIssue: input.access,
    };
  }

  if (!isApplicableRoute(input.persona, input.route)) {
    return baseSnapshot(input.persona, input.tourFree ? "FREE" : "GUIDE");
  }

  if (input.tourFree) {
    const nonFree = resolveApplicable({ ...input, tourFree: false });
    const resumeStep =
      nonFree.state === "GUIDE" && nonFree.step !== null ? nonFree.step : null;
    return {
      ...baseSnapshot(input.persona, "FREE"),
      resumeStep,
    };
  }

  return resolveApplicable(input);
}

export function applyQueryTourFree(snapshot: TourSnapshot): TourSnapshot {
  if (snapshot.state === "EXPIRED") return snapshot;
  return {
    ...snapshot,
    state: "FREE",
    step: null,
    offScript: null,
  };
}
