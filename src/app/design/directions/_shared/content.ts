/**
 * Canonical fixture shared by the three design directions.
 *
 * Data only: no JSX, no class names, no colour values. Every direction renders
 * this exact content so the three guides can be compared element for element.
 */

export const STATUSES = [
  "open",
  "in_progress",
  "waiting_for_customer",
  "resolved",
  "closed",
] as const;

export type TicketStatus = (typeof STATUSES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export type Priority = (typeof PRIORITIES)[number];

export const ROLES = ["owner", "admin", "agent", "customer"] as const;

export type Role = (typeof ROLES)[number];

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  waiting_for_customer: "Waiting for customer",
  resolved: "Resolved",
  closed: "Closed",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  agent: "Agent",
  customer: "Customer",
};

export interface Organisation {
  name: string;
  slug: string;
  viewerRole: Role;
  staffCount: number;
  customerCount: number;
  plan: string;
}

export const organisation: Organisation = {
  name: "Northwind Supply",
  slug: "northwind-supply",
  viewerRole: "owner",
  staffCount: 4,
  customerCount: 3,
  plan: "Team",
};

export interface Person {
  id: string;
  name: string;
  initials: string;
  role: Role;
  email: string;
  jobTitle: string;
}

export const people: Person[] = [
  {
    id: "maya",
    name: "Maya Okonkwo",
    initials: "MO",
    role: "owner",
    email: "maya@northwindsupply.com",
    jobTitle: "Owner",
  },
  {
    id: "daniel",
    name: "Daniel Reyes",
    initials: "DR",
    role: "admin",
    email: "daniel@northwindsupply.com",
    jobTitle: "Support lead",
  },
  {
    id: "priya",
    name: "Priya Nair",
    initials: "PN",
    role: "agent",
    email: "priya@northwindsupply.com",
    jobTitle: "Support agent",
  },
  {
    id: "tom",
    name: "Tom Becker",
    initials: "TB",
    role: "agent",
    email: "tom@northwindsupply.com",
    jobTitle: "Support agent",
  },
  {
    id: "elena",
    name: "Elena Fischer",
    initials: "EF",
    role: "customer",
    email: "elena@fieldandco.example",
    jobTitle: "Field & Co.",
  },
  {
    id: "marcus",
    name: "Marcus Hale",
    initials: "MH",
    role: "customer",
    email: "marcus@haleoutfitters.example",
    jobTitle: "Hale Outfitters",
  },
  {
    id: "sofia",
    name: "Sofia Duarte",
    initials: "SD",
    role: "customer",
    email: "sofia@duartehome.example",
    jobTitle: "Duarte Home",
  },
];

/** Stable id lookup for rendering; ids are the only cross-reference. */
export const personById: Record<string, Person> = Object.fromEntries(
  people.map((person) => [person.id, person]),
);

export interface Ticket {
  key: string;
  subject: string;
  status: TicketStatus;
  priority: Priority;
  assigneeId: string | null;
  requesterId: string;
  updatedAt: string;
  updatedAtIso: string;
  messageCount: number;
  unread: boolean;
}

export const tickets: Ticket[] = [
  {
    key: "TCK-1042",
    subject: "Export fails at 80% when the date range spans a quarter",
    status: "open",
    priority: "high",
    assigneeId: "priya",
    requesterId: "elena",
    updatedAt: "12 minutes ago",
    updatedAtIso: "2026-12-07T10:21:00Z",
    messageCount: 6,
    unread: true,
  },
  {
    key: "TCK-1041",
    subject: "Invoice INV-2291 shows the wrong VAT rate",
    status: "in_progress",
    priority: "urgent",
    assigneeId: "maya",
    requesterId: "marcus",
    updatedAt: "38 minutes ago",
    updatedAtIso: "2026-12-07T09:55:00Z",
    messageCount: 7,
    unread: true,
  },
  {
    key: "TCK-1040",
    subject: "Cannot add a second delivery address",
    status: "waiting_for_customer",
    priority: "normal",
    assigneeId: "daniel",
    requesterId: "sofia",
    updatedAt: "2 hours ago",
    updatedAtIso: "2026-12-07T08:31:00Z",
    messageCount: 3,
    unread: false,
  },
  {
    key: "TCK-1039",
    subject: "Two-factor codes arrive after they expire",
    status: "open",
    priority: "urgent",
    assigneeId: null,
    requesterId: "elena",
    updatedAt: "3 hours ago",
    updatedAtIso: "2026-12-07T07:44:00Z",
    messageCount: 2,
    unread: true,
  },
  {
    key: "TCK-1038",
    subject: "Request: bulk update for product lead times",
    status: "open",
    priority: "low",
    assigneeId: null,
    requesterId: "marcus",
    updatedAt: "5 hours ago",
    updatedAtIso: "2026-12-07T05:18:00Z",
    messageCount: 1,
    unread: false,
  },
  {
    key: "TCK-1037",
    subject: "Order 48120 arrived with two crates missing",
    status: "in_progress",
    priority: "high",
    assigneeId: "tom",
    requesterId: "sofia",
    updatedAt: "Yesterday, 16:40",
    updatedAtIso: "2026-12-06T16:40:00Z",
    messageCount: 9,
    unread: false,
  },
  {
    key: "TCK-1036",
    subject: "Statement download returns a blank PDF",
    status: "resolved",
    priority: "normal",
    assigneeId: "priya",
    requesterId: "elena",
    updatedAt: "Yesterday, 11:02",
    updatedAtIso: "2026-12-06T11:02:00Z",
    messageCount: 5,
    unread: false,
  },
  {
    key: "TCK-1035",
    subject: "Need to change the billing contact on our account",
    status: "waiting_for_customer",
    priority: "low",
    assigneeId: "daniel",
    requesterId: "marcus",
    updatedAt: "Yesterday, 09:18",
    updatedAtIso: "2026-12-06T09:18:00Z",
    messageCount: 2,
    unread: false,
  },
  {
    key: "TCK-1034",
    subject: "API keys rotate without warning",
    status: "in_progress",
    priority: "high",
    assigneeId: "maya",
    requesterId: "sofia",
    updatedAt: "2 days ago",
    updatedAtIso: "2026-12-05T14:20:00Z",
    messageCount: 11,
    unread: false,
  },
  {
    key: "TCK-1033",
    subject: "Duplicate charge on the March invoice",
    status: "resolved",
    priority: "urgent",
    assigneeId: "tom",
    requesterId: "marcus",
    updatedAt: "2 days ago",
    updatedAtIso: "2026-12-05T10:04:00Z",
    messageCount: 6,
    unread: false,
  },
  {
    key: "TCK-1032",
    subject: "Add our warehouse team to the weekly digest",
    status: "closed",
    priority: "low",
    assigneeId: null,
    requesterId: "elena",
    updatedAt: "3 days ago",
    updatedAtIso: "2026-12-04T15:37:00Z",
    messageCount: 4,
    unread: false,
  },
  {
    key: "TCK-1031",
    subject: "Damaged packaging on fragile items",
    status: "closed",
    priority: "normal",
    assigneeId: "priya",
    requesterId: "sofia",
    updatedAt: "4 days ago",
    updatedAtIso: "2026-12-03T12:11:00Z",
    messageCount: 8,
    unread: false,
  },
  {
    key: "TCK-1030",
    subject: "Password reset email never arrives",
    status: "open",
    priority: "normal",
    assigneeId: "tom",
    requesterId: "marcus",
    updatedAt: "5 days ago",
    updatedAtIso: "2026-12-02T09:48:00Z",
    messageCount: 3,
    unread: true,
  },
  {
    key: "TCK-1029",
    subject: "Search does not find orders by purchase order number",
    status: "waiting_for_customer",
    priority: "high",
    assigneeId: "daniel",
    requesterId: "elena",
    updatedAt: "6 days ago",
    updatedAtIso: "2026-12-01T16:26:00Z",
    messageCount: 5,
    unread: false,
  },
];

export const conversationTicketKey = "TCK-1042";

export type MessageKind = "public" | "internal";

export interface MessageAttachment {
  name: string;
  size: string;
}

export interface Message {
  id: string;
  authorId: string;
  kind: MessageKind;
  body: string;
  at: string;
  atIso: string;
  attachment?: MessageAttachment;
}

export const conversation: Message[] = [
  {
    id: "m1",
    authorId: "elena",
    kind: "public",
    body: "Our quarterly stock export stops at about 80% and then the progress bar resets. It has happened three times this morning. The date range is 1 September to 30 November, across all warehouses.",
    at: "Today, 09:12",
    atIso: "2026-12-07T09:12:00Z",
  },
  {
    id: "m2",
    authorId: "priya",
    kind: "public",
    body: "Thanks for the detail, Elena. I can reproduce it with that range. Does it also fail if you narrow the export to a single warehouse?",
    at: "Today, 09:24",
    atIso: "2026-12-07T09:24:00Z",
  },
  {
    id: "m3",
    authorId: "priya",
    kind: "public",
    body: "One more thing: are you exporting CSV or XLSX? The CSV path and the spreadsheet path build the file differently.",
    at: "Today, 09:41",
    atIso: "2026-12-07T09:41:00Z",
  },
  {
    id: "m4",
    authorId: "daniel",
    kind: "internal",
    body: "Reproduced on staging. The CSV writer buffers the whole range in memory before it streams, so anything over roughly 9,000 rows resets. This is ours, not the customer's data. Engineering has the trace.",
    at: "Today, 09:55",
    atIso: "2026-12-07T09:55:00Z",
  },
  {
    id: "m5",
    authorId: "elena",
    kind: "public",
    body: "CSV. Narrowing to one warehouse works, so it is the range rather than our settings. Attaching the export settings we use, in case they help.",
    at: "Today, 10:08",
    atIso: "2026-12-07T10:08:00Z",
    attachment: { name: "export-settings.pdf", size: "184 KB" },
  },
  {
    id: "m6",
    authorId: "priya",
    kind: "public",
    body: "That confirms it. I have raised this with engineering and left a workaround in this thread: export one warehouse at a time until the fix ships. I will update you by Thursday.",
    at: "Today, 10:21",
    atIso: "2026-12-07T10:21:00Z",
  },
];

export type MemberStatus = "active" | "suspended" | "removed";

export interface Member {
  id: string;
  personId: string | null;
  name: string;
  initials: string;
  email: string;
  role: Role;
  status: MemberStatus;
  joinedAt: string;
  lastActive: string;
}

export const members: Member[] = [
  {
    id: "mem-maya",
    personId: "maya",
    name: "Maya Okonkwo",
    initials: "MO",
    email: "maya@northwindsupply.com",
    role: "owner",
    status: "active",
    joinedAt: "12 Jan 2025",
    lastActive: "Now",
  },
  {
    id: "mem-daniel",
    personId: "daniel",
    name: "Daniel Reyes",
    initials: "DR",
    email: "daniel@northwindsupply.com",
    role: "admin",
    status: "active",
    joinedAt: "3 Feb 2025",
    lastActive: "8 minutes ago",
  },
  {
    id: "mem-priya",
    personId: "priya",
    name: "Priya Nair",
    initials: "PN",
    email: "priya@northwindsupply.com",
    role: "agent",
    status: "active",
    joinedAt: "19 Mar 2025",
    lastActive: "1 minute ago",
  },
  {
    id: "mem-tom",
    personId: "tom",
    name: "Tom Becker",
    initials: "TB",
    email: "tom@northwindsupply.com",
    role: "agent",
    status: "active",
    joinedAt: "2 Jun 2025",
    lastActive: "3 hours ago",
  },
  {
    id: "mem-ruth",
    personId: null,
    name: "Ruth Adeyemi",
    initials: "RA",
    email: "ruth@northwindsupply.com",
    role: "agent",
    status: "suspended",
    joinedAt: "14 Aug 2025",
    lastActive: "6 days ago",
  },
  {
    id: "mem-elena",
    personId: "elena",
    name: "Elena Fischer",
    initials: "EF",
    email: "elena@fieldandco.example",
    role: "customer",
    status: "active",
    joinedAt: "7 Apr 2025",
    lastActive: "12 minutes ago",
  },
  {
    id: "mem-marcus",
    personId: "marcus",
    name: "Marcus Hale",
    initials: "MH",
    email: "marcus@haleoutfitters.example",
    role: "customer",
    status: "active",
    joinedAt: "22 Jul 2025",
    lastActive: "38 minutes ago",
  },
  {
    id: "mem-sofia",
    personId: "sofia",
    name: "Sofia Duarte",
    initials: "SD",
    email: "sofia@duartehome.example",
    role: "customer",
    status: "active",
    joinedAt: "9 Sep 2025",
    lastActive: "2 hours ago",
  },
];

export type InvitationStatus = "pending" | "expired" | "revoked" | "accepted";

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  status: InvitationStatus;
  invitedBy: string;
  sentAt: string;
  expiresAt: string;
}

export const invitations: Invitation[] = [
  {
    id: "inv-1",
    email: "nadia.hassan@northwindsupply.com",
    role: "admin",
    status: "pending",
    invitedBy: "Maya Okonkwo",
    sentAt: "5 Dec 2026",
    expiresAt: "12 Dec 2026",
  },
  {
    id: "inv-2",
    email: "lee.park@northwindsupply.com",
    role: "agent",
    status: "pending",
    invitedBy: "Daniel Reyes",
    sentAt: "6 Dec 2026",
    expiresAt: "13 Dec 2026",
  },
  {
    id: "inv-3",
    email: "owen.brooks@brooksprovisions.example",
    role: "customer",
    status: "expired",
    invitedBy: "Maya Okonkwo",
    sentAt: "21 Nov 2026",
    expiresAt: "28 Nov 2026",
  },
];

export type AuditEventKind =
  "invitation" | "membership" | "role" | "suspension";

export interface AuditEvent {
  id: string;
  actor: string;
  action: string;
  target: string;
  at: string;
  atIso: string;
  kind: AuditEventKind;
}

export const auditEvents: AuditEvent[] = [
  {
    id: "aud-1",
    actor: "Daniel Reyes",
    action: "Invited",
    target: "lee.park@northwindsupply.com as Agent",
    at: "Yesterday, 14:12",
    atIso: "2026-12-06T14:12:00Z",
    kind: "invitation",
  },
  {
    id: "aud-2",
    actor: "Maya Okonkwo",
    action: "Changed role",
    target: "Daniel Reyes from Agent to Admin",
    at: "Yesterday, 10:40",
    atIso: "2026-12-06T10:40:00Z",
    kind: "role",
  },
  {
    id: "aud-3",
    actor: "Maya Okonkwo",
    action: "Suspended",
    target: "Ruth Adeyemi",
    at: "2 days ago",
    atIso: "2026-12-05T09:26:00Z",
    kind: "suspension",
  },
  {
    id: "aud-4",
    actor: "Daniel Reyes",
    action: "Revoked invitation",
    target: "owen.brooks@brooksprovisions.example",
    at: "4 days ago",
    atIso: "2026-12-03T16:05:00Z",
    kind: "invitation",
  },
  {
    id: "aud-5",
    actor: "Maya Okonkwo",
    action: "Accepted invitation",
    target: "Sofia Duarte as Customer",
    at: "9 Sep 2025",
    atIso: "2025-09-09T11:20:00Z",
    kind: "membership",
  },
  {
    id: "aud-6",
    actor: "Maya Okonkwo",
    action: "Reactivated",
    target: "Tom Becker",
    at: "28 Aug 2025",
    atIso: "2025-08-28T08:15:00Z",
    kind: "membership",
  },
];

export type NotificationKind = "assigned" | "reply" | "status" | "note";

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  detail: string;
  ticketKey: string;
  at: string;
  atIso: string;
  unread: boolean;
}

export const notifications: Notification[] = [
  {
    id: "not-1",
    kind: "assigned",
    title: "Maya assigned TCK-1042 to you",
    detail: "Export fails at 80% when the date range spans a quarter",
    ticketKey: "TCK-1042",
    at: "12 minutes ago",
    atIso: "2026-12-07T10:09:00Z",
    unread: true,
  },
  {
    id: "not-2",
    kind: "reply",
    title: "Elena Fischer replied",
    detail: "Invoice INV-2291 shows the wrong VAT rate",
    ticketKey: "TCK-1041",
    at: "38 minutes ago",
    atIso: "2026-12-07T09:55:00Z",
    unread: true,
  },
  {
    id: "not-3",
    kind: "status",
    title: "TCK-1036 was resolved",
    detail: "Statement download returns a blank PDF",
    ticketKey: "TCK-1036",
    at: "Yesterday, 11:02",
    atIso: "2026-12-06T11:02:00Z",
    unread: false,
  },
  {
    id: "not-4",
    kind: "note",
    title: "Daniel mentioned you in a note",
    detail: "API keys rotate without warning",
    ticketKey: "TCK-1034",
    at: "2 days ago",
    atIso: "2026-12-05T15:03:00Z",
    unread: false,
  },
];

export type EmptyStateId =
  "nothing-yet" | "no-matches" | "filtered-to-nothing" | "permission-denied";

export interface EmptyState {
  id: EmptyStateId;
  label: string;
  title: string;
  body: string;
  action: string;
}

export const emptyStates: Record<EmptyStateId, EmptyState> = {
  "nothing-yet": {
    id: "nothing-yet",
    label: "Nothing yet",
    title: "The queue is empty",
    body: "When a customer writes in, their request appears here. Invite a customer to get the queue started.",
    action: "Invite a customer",
  },
  "no-matches": {
    id: "no-matches",
    label: "No matches",
    title: 'No results for "quarterly export"',
    body: "Check the spelling, or search by ticket number. TCK-1042 is the closest match in this queue.",
    action: "Clear search",
  },
  "filtered-to-nothing": {
    id: "filtered-to-nothing",
    label: "Filtered to nothing",
    title: "No tickets match these filters",
    body: "Priority urgent and assignee Unassigned return nothing in the last seven days. Widen the filters to see the rest of the queue.",
    action: "Clear filters",
  },
  "permission-denied": {
    id: "permission-denied",
    label: "Permission denied",
    title: "You do not have access to this page",
    body: "The audit log is available to owners and admins. Your role is Agent, so you can still work the queue and open any ticket.",
    action: "Go to the queue",
  },
};

export interface GuideSection {
  id: string;
  title: string;
}

export const guideSections: GuideSection[] = [
  { id: "thesis", title: "Thesis" },
  { id: "foundations", title: "Foundations" },
  { id: "controls", title: "Controls" },
  { id: "states", title: "State matrix" },
  { id: "product", title: "Product components" },
  { id: "composition", title: "Composition" },
  { id: "customer", title: "Customer shell" },
  { id: "responsive", title: "Responsive" },
  { id: "accessibility", title: "Accessibility contract" },
  { id: "do-dont", title: "Do / Don't" },
  { id: "tokens", title: "Token reference" },
];
