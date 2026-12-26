import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { listTicketEvents } from "@/features/audit/queries";
import type { TicketHistoryEvent } from "@/features/audit/domain";
import {
  listPublicMessages,
  listThreadMessages,
  type PublicMessage,
} from "@/features/conversations/queries";
import {
  DEMO_MISSION_TICKET,
  DEMO_PERSONAS,
  type DemoAssignmentSummary,
  type DemoPersonaKey,
} from "@/features/demo/domain";
import { demoRemainingSeconds } from "@/features/demo/components/demo-bar-state";
import {
  buildTourSnapshot,
  type GuideEvent,
  type GuideEventPerson,
  type GuideThreadMessage,
  type TourRoute,
  type TourSnapshot,
  type TourStep,
  type TourTicketState,
} from "@/features/demo/components/guide-state";
import {
  getStaffTicketDetail,
  getTicketDetail,
} from "@/features/tickets/queries";
import { getVerifiedClaims } from "@/lib/auth/server";
import {
  resolveOrganization,
  type ResolvedOrganization,
} from "@/lib/tenant/resolve-organization";
import { readDemoTourMode } from "./cookies";
import { getDemoRequestContext, type DemoRequestContext } from "./guard";

export type DemoTourContext = {
  readonly demo: DemoRequestContext;
  readonly assignment: DemoAssignmentSummary | null;
  readonly persona: DemoPersonaKey | null;
  readonly snapshot: TourSnapshot | null;
  readonly tourCookieFree: boolean;
  readonly canResume: boolean;
  readonly resumeStep?: TourStep | null;
  readonly remainingSeconds: number;
};

type MissionData = {
  missionTicket: TourTicketState;
  messages: readonly GuideThreadMessage[] | null;
  events: readonly GuideEvent[] | null;
};

const EMPTY_MISSION_DATA: MissionData = {
  missionTicket: null,
  messages: null,
  events: null,
};

const EXPECTED_ROLE: Record<DemoPersonaKey, string> = {
  customer: "customer",
  agent: "agent",
  owner: "owner",
};

function emptyTourContext(
  demo: DemoRequestContext,
  assignment: DemoAssignmentSummary | null,
  remainingSeconds: number,
): DemoTourContext {
  return {
    demo,
    assignment,
    persona: null,
    snapshot: null,
    tourCookieFree: false,
    canResume: false,
    resumeStep: null,
    remainingSeconds,
  };
}

function parseTourRoute(pathname: string | null): TourRoute {
  if (!pathname) return { kind: "other" };
  if (/^\/o\/[^/]+\/?$/.test(pathname)) {
    return { kind: "dashboard" };
  }
  const ticket = /^\/o\/[^/]+\/tickets\/(\d+)\/?$/.exec(pathname);
  if (ticket) {
    const ticketNumber = Number.parseInt(ticket[1], 10);
    if (Number.isSafeInteger(ticketNumber)) {
      return { kind: "ticket", ticketNumber };
    }
  }
  return { kind: "other" };
}

function personaForClaims(
  assignment: DemoAssignmentSummary,
  userId: string,
): DemoPersonaKey | null {
  for (const persona of DEMO_PERSONAS) {
    if (assignment.personaUserIds[persona] === userId) return persona;
  }
  return null;
}

function resolveAccess(
  resolved: ResolvedOrganization | null,
  persona: DemoPersonaKey,
): "ok" | "membership_lost" | "role_lost" {
  if (!resolved) return "membership_lost";
  return resolved.membership.role === EXPECTED_ROLE[persona]
    ? "ok"
    : "role_lost";
}

function isApplicableRoute(persona: DemoPersonaKey, route: TourRoute): boolean {
  if (persona === "owner") return route.kind === "dashboard";
  return (
    route.kind === "ticket" && route.ticketNumber === DEMO_MISSION_TICKET.number
  );
}

function toGuideMessage(
  message: Pick<PublicMessage, "id" | "createdAt" | "author">,
  visibility: string,
): GuideThreadMessage {
  return {
    id: message.id,
    createdAt: message.createdAt,
    visibility,
    author: {
      displayName: message.author.displayName,
      isDeleted: message.author.isDeleted,
    },
  };
}

function toGuidePerson(person: {
  readonly kind: string;
  readonly name?: string;
}): GuideEventPerson {
  return person.kind === "user" && typeof person.name === "string"
    ? { kind: person.kind, name: person.name }
    : { kind: person.kind };
}

function toGuideEvent(event: TicketHistoryEvent): GuideEvent {
  return {
    id: event.id,
    createdAt: event.createdAt,
    eventType: event.eventType,
    actor: toGuidePerson(event.actor),
    assigneeNames: {
      from: event.assigneeNames.from
        ? toGuidePerson(event.assigneeNames.from)
        : null,
      to: event.assigneeNames.to ? toGuidePerson(event.assigneeNames.to) : null,
    },
  };
}

function missionTicketFrom(
  detail: { readonly number: number; readonly status: string } | null,
): TourTicketState {
  if (!detail) return null;
  return {
    number: detail.number,
    status: detail.status,
    composerAvailable: detail.status !== "closed",
  };
}

async function loadCustomerMission(
  claims: NonNullable<Awaited<ReturnType<typeof getVerifiedClaims>>>,
  organizationId: string,
): Promise<MissionData> {
  let detail;
  try {
    detail = await getTicketDetail(
      claims,
      organizationId,
      DEMO_MISSION_TICKET.number,
    );
  } catch {
    return EMPTY_MISSION_DATA;
  }
  const missionTicket = missionTicketFrom(detail);
  if (!detail) return EMPTY_MISSION_DATA;

  let messages: readonly GuideThreadMessage[] | null;
  try {
    const page = await listPublicMessages(claims, organizationId, detail.id);
    messages = page.messages.map((message) =>
      toGuideMessage(message, "public"),
    );
  } catch {
    messages = null;
  }
  return { missionTicket, messages, events: null };
}

async function loadStaffMission(
  claims: NonNullable<Awaited<ReturnType<typeof getVerifiedClaims>>>,
  organizationId: string,
): Promise<MissionData> {
  let detail;
  try {
    detail = await getStaffTicketDetail(
      claims,
      organizationId,
      DEMO_MISSION_TICKET.number,
    );
  } catch {
    return EMPTY_MISSION_DATA;
  }
  const missionTicket = missionTicketFrom(detail);
  if (!detail) return EMPTY_MISSION_DATA;

  const [messagesResult, eventsResult] = await Promise.allSettled([
    listThreadMessages(claims, organizationId, detail.id),
    listTicketEvents(claims, organizationId, detail.id),
  ]);
  const messages: readonly GuideThreadMessage[] | null =
    messagesResult.status === "fulfilled"
      ? messagesResult.value.messages.map((message) =>
          toGuideMessage(message, message.visibility),
        )
      : null;
  const events: readonly GuideEvent[] | null =
    eventsResult.status === "fulfilled"
      ? eventsResult.value.map(toGuideEvent)
      : null;
  return { missionTicket, messages, events };
}

export const getDemoTourContext = cache(
  async (orgSlug: string): Promise<DemoTourContext> => {
    const demo = await getDemoRequestContext();
    if (
      demo.status !== "active" ||
      demo.assignment.organizationSlug !== orgSlug
    ) {
      return emptyTourContext(demo, null, 0);
    }

    const assignment = demo.assignment;
    const remainingSeconds = demoRemainingSeconds(assignment);
    const [claims, resolved, cookieStore, headerStore] = await Promise.all([
      getVerifiedClaims(),
      resolveOrganization(orgSlug),
      cookies(),
      headers(),
    ]);

    if (!claims) {
      return emptyTourContext(demo, assignment, remainingSeconds);
    }

    const persona = personaForClaims(assignment, claims.sub);
    if (!persona) {
      return emptyTourContext(demo, assignment, remainingSeconds);
    }

    const tourCookie = readDemoTourMode(
      cookieStore.getAll(),
      assignment.assignmentId,
    );
    const tourCookieFree = tourCookie.mode === "free";
    const route = parseTourRoute(headerStore.get("x-tcktr-pathname"));
    const access = resolveAccess(resolved, persona);
    const organizationId =
      resolved?.organization.id ?? assignment.organizationId;

    let missionData = EMPTY_MISSION_DATA;
    if (
      access === "ok" &&
      (isApplicableRoute(persona, route) || tourCookieFree)
    ) {
      missionData =
        persona === "customer"
          ? await loadCustomerMission(claims, organizationId)
          : await loadStaffMission(claims, organizationId);
    }

    const snapshot = buildTourSnapshot({
      persona,
      assignmentStatus: "active",
      tourFree: tourCookieFree,
      access,
      route,
      missionTicket: missionData.missionTicket,
      messages: missionData.messages,
      events: missionData.events,
    });
    const canResume =
      tourCookieFree &&
      snapshot.state === "FREE" &&
      snapshot.resumeStep !== null;
    const guideRoute: TourRoute =
      persona === "owner"
        ? { kind: "dashboard" }
        : { kind: "ticket", ticketNumber: DEMO_MISSION_TICKET.number };
    const resumeStep =
      tourCookieFree && access === "ok"
        ? buildTourSnapshot({
            persona,
            assignmentStatus: "active",
            tourFree: true,
            access,
            route: guideRoute,
            missionTicket: missionData.missionTicket,
            messages: missionData.messages,
            events: missionData.events,
          }).resumeStep
        : null;

    return {
      demo,
      assignment,
      persona,
      snapshot,
      tourCookieFree,
      canResume,
      resumeStep,
      remainingSeconds,
    };
  },
);
