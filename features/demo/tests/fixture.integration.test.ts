import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import { claimsFor } from "@/tests/support/attachments";
import {
  claimDemoSlot,
  seedAndActivateDemoAssignment,
} from "@/features/demo/server/assignments";
import { purgeDemoAssignment } from "@/features/demo/server/purge";
import { createMarkedDemoPersona } from "./demo-fixtures";
import { getDashboardSnapshotForClaims } from "@/features/dashboard/queries";
import {
  listPublicMessages,
  listThreadMessages,
} from "@/features/conversations/queries";
import { listTicketEvents } from "@/features/audit/queries";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("demo-fixture");

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

let postgres: pg.Client;
const assignmentIds: string[] = [];

const tokenHash = hash(`token:${randomUUID()}`);
const ipHash = hash(`ip:${randomUUID()}`);

async function cleanupAssignments() {
  for (const id of assignmentIds) {
    await purgeDemoAssignment(id).catch(() => undefined);
  }
  if (assignmentIds.length > 0) {
    await postgres.query(
      "delete from private.demo_assignments where id = any($1::uuid[])",
      [assignmentIds],
    );
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  try {
    await cleanupAssignments();
  } finally {
    await run.cleanup();
    await postgres?.end();
  }
});

describe("showcase fixture baseline", () => {
  it("seeds Harbour Supply with the exact 10-ticket baseline, audit, notifications and no counters", async () => {
    const claimed = await claimDemoSlot({ tokenHash, ipHash });
    assignmentIds.push(claimed.assignmentId);
    expect(claimed.tokenHash).toBe(tokenHash);

    const maya = await createMarkedDemoPersona({
      run,
      assignmentId: claimed.assignmentId,
      persona: "customer",
    });
    const jordan = await createMarkedDemoPersona({
      run,
      assignmentId: claimed.assignmentId,
      persona: "agent",
    });
    const priya = await createMarkedDemoPersona({
      run,
      assignmentId: claimed.assignmentId,
      persona: "owner",
    });

    const activation = await seedAndActivateDemoAssignment({
      assignmentId: claimed.assignmentId,
      personaUserIds: {
        customer: maya.id,
        agent: jordan.id,
        owner: priya.id,
      },
    });
    expect(activation.organizationSlug).toBe("harbour-supply");
    expect(Date.parse(activation.expiresAt)).toBeGreaterThan(Date.now());

    const org = await postgres.query<{
      id: string;
      name: string;
      slug: string;
      next_ticket_number: number;
      storage_used_bytes: string;
    }>(
      `select id, name, slug, next_ticket_number, storage_used_bytes
         from public.organizations where id = $1`,
      [activation.organizationId],
    );
    expect(org.rows[0]).toEqual({
      id: activation.organizationId,
      name: "Harbour Supply",
      slug: "harbour-supply",
      next_ticket_number: 1053,
      storage_used_bytes: "0",
    });

    const members = await postgres.query<{
      role: string;
      status: string;
      display_name: string;
      user_id: string;
    }>(
      `select m.role, m.status, p.display_name, m.user_id
         from public.memberships m
         join public.profiles p on p.id = m.user_id
        where m.organization_id = $1
        order by m.role`,
      [activation.organizationId],
    );
    expect(members.rows).toEqual([
      {
        role: "agent",
        status: "active",
        display_name: "Jordan Blake",
        user_id: jordan.id,
      },
      {
        role: "customer",
        status: "active",
        display_name: "Maya Chen",
        user_id: maya.id,
      },
      {
        role: "owner",
        status: "active",
        display_name: "Paul Novak",
        user_id: priya.id,
      },
    ]);

    const tickets = await postgres.query<{
      number: number;
      subject: string;
      status: string;
      priority: string;
      version: number;
      assignee: string | null;
      customer: string;
    }>(
      `select t.number, t.subject, t.status, t.priority, t.version,
              assignee.display_name as assignee, customer.display_name as customer
         from public.tickets t
         join public.profiles customer on customer.id = t.customer_user_id
         left join public.profiles assignee on assignee.id = t.assignee_user_id
        where t.organization_id = $1
        order by t.number desc`,
      [activation.organizationId],
    );
    expect(tickets.rows).toEqual([
      {
        number: 1052,
        subject: "Export to CSV times out for large accounts",
        status: "in_progress",
        priority: "normal",
        version: 3,
        assignee: "Paul Novak",
        customer: "Maya Chen",
      },
      {
        number: 1051,
        subject: "Two seats billed twice in the same month",
        status: "open",
        priority: "high",
        version: 2,
        assignee: null,
        customer: "Maya Chen",
      },
      {
        number: 1050,
        subject: "Cannot download VAT invoices from the billing portal",
        status: "resolved",
        priority: "normal",
        version: 3,
        assignee: "Jordan Blake",
        customer: "Maya Chen",
      },
      {
        number: 1049,
        subject: "Order arrived with two damaged pallets",
        status: "waiting_for_customer",
        priority: "urgent",
        version: 4,
        assignee: "Jordan Blake",
        customer: "Maya Chen",
      },
      {
        number: 1048,
        subject: "Bank transfer payment not showing on account",
        status: "in_progress",
        priority: "high",
        version: 4,
        assignee: "Jordan Blake",
        customer: "Maya Chen",
      },
      {
        number: 1047,
        subject: "Need to add a second buyer to the account",
        status: "closed",
        priority: "low",
        version: 5,
        assignee: "Jordan Blake",
        customer: "Maya Chen",
      },
      {
        number: 1046,
        subject: "Refund missing from February invoice",
        status: "open",
        priority: "normal",
        version: 1,
        assignee: null,
        customer: "Maya Chen",
      },
      {
        number: 1045,
        subject: "Duplicate delivery charge on last week's order",
        status: "resolved",
        priority: "normal",
        version: 3,
        assignee: "Jordan Blake",
        customer: "Maya Chen",
      },
      {
        number: 1039,
        subject: "Wrong currency shown on the EU invoice",
        status: "open",
        priority: "normal",
        version: 1,
        assignee: null,
        customer: "Maya Chen",
      },
      {
        number: 1035,
        subject: "Payment receipt missing after a successful charge",
        status: "open",
        priority: "low",
        version: 2,
        assignee: null,
        customer: "Maya Chen",
      },
    ]);

    const statusTotals = await postgres.query<{
      status: string;
      total: number;
    }>(
      `select status, count(*)::int as total from public.tickets
        where organization_id = $1 group by 1 order by 1`,
      [activation.organizationId],
    );
    expect(statusTotals.rows).toEqual([
      { status: "closed", total: 1 },
      { status: "in_progress", total: 2 },
      { status: "open", total: 4 },
      { status: "resolved", total: 2 },
      { status: "waiting_for_customer", total: 1 },
    ]);
    const priorityTotals = await postgres.query<{
      priority: string;
      total: number;
    }>(
      `select priority, count(*)::int as total from public.tickets
        where organization_id = $1 group by 1 order by 1`,
      [activation.organizationId],
    );
    expect(priorityTotals.rows).toEqual([
      { priority: "high", total: 2 },
      { priority: "low", total: 2 },
      { priority: "normal", total: 5 },
      { priority: "urgent", total: 1 },
    ]);
    const assigneeTotals = await postgres.query<{
      assignee: string;
      total: number;
    }>(
      `select coalesce(assignee.display_name, 'Unassigned') as assignee,
              count(*)::int as total
         from public.tickets t
         left join public.profiles assignee on assignee.id = t.assignee_user_id
        where t.organization_id = $1
        group by 1 order by 1`,
      [activation.organizationId],
    );
    // Baseline plus the mission self-assignment (TCK-1046 -> Jordan) yields
    // Paul 1 / Unassigned 3 / Jordan 6.
    expect(assigneeTotals.rows).toEqual([
      { assignee: "Jordan Blake", total: 5 },
      { assignee: "Paul Novak", total: 1 },
      { assignee: "Unassigned", total: 4 },
    ]);

    const dashboard = await getDashboardSnapshotForClaims(
      claimsFor(priya.id),
      activation.organizationId,
    );
    expect(dashboard?.counts).toEqual({
      total: 10,
      byStatus: {
        open: 4,
        in_progress: 2,
        waiting_for_customer: 1,
        resolved: 2,
        closed: 1,
      },
      byPriority: { low: 2, normal: 5, high: 2, urgent: 1 },
      assignedToViewer: 1,
      unassigned: 4,
    });
    expect(dashboard?.queues.assigned.map((row) => row.number)).toEqual([1052]);
    expect(dashboard?.queues.unassigned.map((row) => row.number)).toEqual([
      1051, 1039, 1035, 1046,
    ]);

    const mission = await postgres.query<{ id: string }>(
      "select id from public.tickets where organization_id = $1 and number = 1046",
      [activation.organizationId],
    );
    const missionId = mission.rows[0]?.id;
    expect(missionId).toBeTruthy();

    const publicMessages = await listPublicMessages(
      claimsFor(maya.id),
      activation.organizationId,
      missionId!,
    );
    expect(publicMessages.messages.map((message) => message.body)).toEqual([
      "We were promised a refund on the February invoice but it is still missing from the total.",
      "Thanks Maya. I can see the refund was approved, so I am checking why it has not reached the February invoice yet.",
    ]);
    const staffMessages = await listThreadMessages(
      claimsFor(jordan.id),
      activation.organizationId,
      missionId!,
    );
    expect(staffMessages.messages.every((m) => m.visibility === "public")).toBe(
      true,
    );

    const missionEvents = await listTicketEvents(
      claimsFor(jordan.id),
      activation.organizationId,
      missionId!,
    );
    expect(missionEvents.map((event) => event.eventType)).toEqual([
      "ticket.created",
    ]);
    expect(missionEvents[0]?.actor).toEqual({
      kind: "user",
      name: "Maya Chen",
    });

    const auditTypes = await postgres.query<{
      event_type: string;
      total: number;
    }>(
      `select event_type, count(*)::int as total
         from public.audit_events
        where organization_id = $1
        group by 1 order by 1`,
      [activation.organizationId],
    );
    expect(auditTypes.rows).toEqual([
      { event_type: "organization.created", total: 1 },
      { event_type: "ticket.assigned", total: 6 },
      { event_type: "ticket.created", total: 10 },
      { event_type: "ticket.priority_changed", total: 5 },
      { event_type: "ticket.status_changed", total: 7 },
    ]);

    const notifications = await postgres.query<{
      id: string;
      recipient: string;
      type: string;
      ticket_number: number;
      read_at: Date | null;
      id_matches_formula: boolean;
      event_id: string;
      ticket_id: string;
    }>(
      `select n.id, recipient.display_name as recipient, n.type,
              t.number as ticket_number, n.read_at,
              n.id = md5((n.payload ->> 'eventId') || ':' || n.recipient_user_id::text || ':' || n.type)::uuid as id_matches_formula,
              n.payload ->> 'eventId' as event_id,
              n.ticket_id::text as ticket_id
         from public.notifications n
         join public.profiles recipient on recipient.id = n.recipient_user_id
         join public.tickets t on t.id = n.ticket_id
        where n.organization_id = $1
        order by recipient.display_name`,
      [activation.organizationId],
    );
    expect(
      notifications.rows.map((row) => ({
        recipient: row.recipient,
        type: row.type,
        ticket_number: row.ticket_number,
        read_at: row.read_at,
        id_matches_formula: row.id_matches_formula,
        has_ticket_payload: row.ticket_id !== null,
        has_event_payload: row.event_id.length > 0,
      })),
    ).toEqual([
      {
        recipient: "Jordan Blake",
        type: "ticket.assigned",
        ticket_number: 1048,
        read_at: null,
        id_matches_formula: true,
        has_ticket_payload: true,
        has_event_payload: true,
      },
      {
        recipient: "Maya Chen",
        type: "ticket.reply_public_staff",
        ticket_number: 1046,
        read_at: null,
        id_matches_formula: true,
        has_ticket_payload: true,
        has_event_payload: true,
      },
      {
        recipient: "Paul Novak",
        type: "ticket.reply_public_customer",
        ticket_number: 1052,
        read_at: null,
        id_matches_formula: true,
        has_ticket_payload: true,
        has_event_payload: true,
      },
    ]);

    const attachments = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.message_attachments where organization_id = $1",
      [activation.organizationId],
    );
    expect(attachments.rows[0]?.total).toBe(0);

    const counters = await postgres.query<{ total: number }>(
      `select count(*)::int as total from private.rate_limit_counters
        where user_id = any($1::uuid[])`,
      [[maya.id, jordan.id, priya.id]],
    );
    expect(counters.rows[0]?.total).toBe(0);

    // Idempotent re-seed returns the same active assignment without duplicate
    // rows.
    const again = await seedAndActivateDemoAssignment({
      assignmentId: claimed.assignmentId,
      personaUserIds: {
        customer: maya.id,
        agent: jordan.id,
        owner: priya.id,
      },
    });
    expect(again).toEqual(activation);
    const ticketCount = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.tickets where organization_id = $1",
      [activation.organizationId],
    );
    expect(ticketCount.rows[0]?.total).toBe(10);
  });
});
