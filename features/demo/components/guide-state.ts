import { DEMO_PEOPLE } from "@/features/demo/domain";

export type GuidePublicMessage = {
  readonly author: {
    readonly displayName: string;
    readonly isDeleted?: boolean;
  };
};

export type GuideThreadMessage = GuidePublicMessage & {
  readonly visibility: string;
};

export type GuideEventPerson = {
  readonly kind: string;
  readonly name?: string;
};

export type GuideEvent = {
  readonly eventType: string;
  readonly actor?: GuideEventPerson;
  readonly assigneeNames?: {
    readonly from: GuideEventPerson | null;
    readonly to: GuideEventPerson | null;
  };
};

export type StaffGuideChecklist = {
  readonly assignedSelf: boolean;
  readonly repliedPublicly: boolean;
  readonly addedInternalNote: boolean;
};

export type OwnerEvidence = {
  readonly history: boolean;
  readonly conversation: boolean;
  readonly note: boolean;
};

const MAYA = DEMO_PEOPLE.customer.name;
const JORDAN = DEMO_PEOPLE.agent.name;

function isJordanMessage(message: GuidePublicMessage): boolean {
  return (
    message.author.isDeleted !== true && message.author.displayName === JORDAN
  );
}

function isMayaMessage(message: GuidePublicMessage): boolean {
  return (
    message.author.isDeleted !== true && message.author.displayName === MAYA
  );
}

function assignedToJordan(event: GuideEvent): boolean {
  const target = event.assigneeNames?.to;
  return (
    event.eventType === "ticket.assigned" &&
    target?.kind === "user" &&
    target.name === JORDAN
  );
}

export function deriveCustomerGuideStep(
  messages: readonly GuidePublicMessage[],
): "step1" | "step3" | null {
  const mayaReplies = messages.filter(isMayaMessage).length;
  const jordanReplies = messages.filter(isJordanMessage).length;
  if (mayaReplies >= 2 && jordanReplies >= 2) {
    return "step3";
  }
  if (mayaReplies >= 2) {
    return "step1";
  }
  return null;
}

export function deriveStaffGuideChecklist(
  messages: readonly GuideThreadMessage[],
  events: readonly GuideEvent[],
): StaffGuideChecklist {
  return {
    assignedSelf: events.some(assignedToJordan),
    repliedPublicly:
      messages.filter(
        (message) =>
          message.visibility === "public" && isJordanMessage(message),
      ).length >= 2,
    addedInternalNote: messages.some(
      (message) =>
        message.visibility === "internal" && isJordanMessage(message),
    ),
  };
}

export function deriveStaffGuideStep(
  messages: readonly GuideThreadMessage[],
  events: readonly GuideEvent[],
): "step2" | null {
  const checklist = deriveStaffGuideChecklist(messages, events);
  return checklist.assignedSelf &&
    checklist.repliedPublicly &&
    checklist.addedInternalNote
    ? "step2"
    : null;
}

export function deriveOwnerEvidence(
  messages: readonly GuideThreadMessage[],
  events: readonly GuideEvent[],
): OwnerEvidence {
  const checklist = deriveStaffGuideChecklist(messages, events);
  return {
    history: checklist.assignedSelf,
    conversation: checklist.repliedPublicly,
    note: checklist.addedInternalNote,
  };
}

export function hasOwnerMissionEvidence(
  messages: readonly GuideThreadMessage[],
  events: readonly GuideEvent[],
): boolean {
  const evidence = deriveOwnerEvidence(messages, events);
  return evidence.history && evidence.conversation && evidence.note;
}
