import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Declarative half of the schema: tables, columns, keys, checks and indexes.
// Roles, grants, RLS policies, SECURITY DEFINER helpers and structural triggers
// live in `drizzle/migrations/*_security_objects/migration.sql` so they stay in
// reviewed SQL. SPEC §8 owns the normative model.

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  displayName: text("display_name").notNull(),
  avatarPath: text("avatar_path"),
  isDeleted: boolean("is_deleted").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    nextTicketNumber: integer("next_ticket_number").notNull().default(1),
    storageUsedBytes: bigint("storage_used_bytes", { mode: "number" })
      .notNull()
      .default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("organizations_slug_key").on(t.slug),
    check("organizations_name_not_blank", sql`btrim(${t.name}) <> ''`),
    check(
      "organizations_slug_format",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      "organizations_next_ticket_number_positive",
      sql`${t.nextTicketNumber} > 0`,
    ),
    check(
      "organizations_storage_used_bytes_non_negative",
      sql`${t.storageUsedBytes} >= 0`,
    ),
  ],
);

export const organizationSlugs = pgTable(
  "organization_slugs",
  {
    slug: text("slug").primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("organization_slugs_organization_id_idx").on(t.organizationId)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    role: text("role").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("memberships_organization_id_user_id_key").on(
      t.organizationId,
      t.userId,
    ),
    unique("memberships_organization_id_id_key").on(t.organizationId, t.id),
    uniqueIndex("memberships_one_active_owner_idx")
      .on(t.organizationId)
      .where(sql`${t.role} = 'owner' and ${t.status} = 'active'`),
    index("memberships_user_id_idx").on(t.userId),
    check(
      "memberships_role_check",
      sql`${t.role} in ('owner', 'admin', 'agent', 'customer')`,
    ),
    check(
      "memberships_status_check",
      sql`${t.status} in ('active', 'suspended', 'removed', 'deleted_user')`,
    ),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    email: text("email").notNull(),
    role: text("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '7 days'`),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("invitations_token_hash_key").on(t.tokenHash),
    uniqueIndex("invitations_one_pending_per_email_idx")
      .on(t.organizationId, t.email)
      .where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null`),
    index("invitations_organization_id_idx").on(t.organizationId),
    check(
      "invitations_role_check",
      sql`${t.role} in ('admin', 'agent', 'customer')`,
    ),
    check("invitations_email_normalized", sql`${t.email} = lower(${t.email})`),
  ],
);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    number: integer("number").notNull(),
    customerUserId: uuid("customer_user_id").notNull(),
    assigneeUserId: uuid("assignee_user_id"),
    subject: text("subject").notNull(),
    status: text("status").notNull(),
    priority: text("priority").notNull().default("normal"),
    version: integer("version").notNull().default(1),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (t) => [
    unique("tickets_organization_id_number_key").on(t.organizationId, t.number),
    unique("tickets_organization_id_id_key").on(t.organizationId, t.id),
    uniqueIndex("tickets_idempotency_idx")
      .on(t.organizationId, t.customerUserId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index("tickets_organization_id_status_idx").on(t.organizationId, t.status),
    index("tickets_organization_id_assignee_user_id_idx").on(
      t.organizationId,
      t.assigneeUserId,
    ),
    index("tickets_organization_id_customer_user_id_idx").on(
      t.organizationId,
      t.customerUserId,
    ),
    index("tickets_organization_id_priority_idx").on(
      t.organizationId,
      t.priority,
    ),
    index("tickets_organization_id_updated_at_idx").on(
      t.organizationId,
      t.updatedAt,
      t.number,
    ),
    foreignKey({
      name: "tickets_organization_id_customer_user_id_fkey",
      columns: [t.organizationId, t.customerUserId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "tickets_organization_id_assignee_user_id_fkey",
      columns: [t.organizationId, t.assigneeUserId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete("restrict"),
    check("tickets_number_positive", sql`${t.number} > 0`),
    check("tickets_version_positive", sql`${t.version} > 0`),
    check(
      "tickets_status_check",
      sql`${t.status} in ('open', 'in_progress', 'waiting_for_customer', 'resolved', 'closed')`,
    ),
    check(
      "tickets_priority_check",
      sql`${t.priority} in ('low', 'normal', 'high', 'urgent')`,
    ),
    check("tickets_subject_not_blank", sql`btrim(${t.subject}) <> ''`),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    ticketId: uuid("ticket_id").notNull(),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    visibility: text("visibility").notNull(),
    body: text("body").notNull(),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("messages_organization_id_id_key").on(t.organizationId, t.id),
    uniqueIndex("messages_idempotency_idx")
      .on(t.organizationId, t.ticketId, t.authorUserId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    index("messages_organization_id_ticket_id_created_at_id_idx").on(
      t.organizationId,
      t.ticketId,
      t.createdAt,
      t.id,
    ),
    index("messages_organization_id_ticket_id_created_at_idx").on(
      t.organizationId,
      t.ticketId,
      t.createdAt,
    ),
    foreignKey({
      name: "messages_organization_id_ticket_id_fkey",
      columns: [t.organizationId, t.ticketId],
      foreignColumns: [tickets.organizationId, tickets.id],
    }).onDelete("restrict"),
    check(
      "messages_visibility_check",
      sql`${t.visibility} in ('public', 'internal')`,
    ),
  ],
);

export const messageAttachments = pgTable(
  "message_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    messageId: uuid("message_id"),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    storagePath: text("storage_path").notNull(),
    originalFilename: text("original_filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    status: text("status").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reapAttempts: integer("reap_attempts").notNull().default(0),
    reapClaimedAt: timestamp("reap_claimed_at", { withTimezone: true }),
  },
  (t) => [
    unique("message_attachments_storage_path_key").on(t.storagePath),
    index("message_attachments_organization_id_message_id_idx").on(
      t.organizationId,
      t.messageId,
    ),
    index("message_attachments_status_idx").on(t.status),
    index("message_attachments_reap_idx")
      .on(t.reapAttempts, t.createdAt, t.id)
      .where(sql`${t.status} = 'expired'`),
    index("message_attachments_pending_expiry_idx")
      .on(t.createdAt, t.id)
      .where(sql`${t.status} = 'pending'`),
    foreignKey({
      name: "message_attachments_organization_id_organizations_id_fkey",
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "message_attachments_organization_id_message_id_fkey",
      columns: [t.organizationId, t.messageId],
      foreignColumns: [messages.organizationId, messages.id],
    }).onDelete("restrict"),
    check(
      "message_attachments_status_check",
      sql`${t.status} in ('pending', 'available', 'expired', 'reclaimed')`,
    ),
    check(
      "message_attachments_state_check",
      sql`(${t.status} = 'pending' and ${t.messageId} is null)
        or (${t.status} = 'available' and ${t.messageId} is not null)
        or (${t.status} in ('expired', 'reclaimed') and ${t.messageId} is null)`,
    ),
    check(
      "message_attachments_content_type_check",
      sql`${t.contentType} in ('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'text/markdown')`,
    ),
    check(
      "message_attachments_size_bytes_check",
      sql`${t.sizeBytes} > 0 and ${t.sizeBytes} <= 10485760`,
    ),
    check(
      "message_attachments_original_filename_check",
      sql`char_length(btrim(${t.originalFilename})) between 1 and 255`,
    ),
    check(
      "message_attachments_available_verified_check",
      sql`${t.status} <> 'available' or ${t.verifiedAt} is not null`,
    ),
    check(
      "message_attachments_reap_attempts_check",
      sql`${t.reapAttempts} >= 0`,
    ),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    ticketId: uuid("ticket_id"),
    actorUserId: uuid("actor_user_id").references(() => profiles.id, {
      onDelete: "restrict",
    }),
    actorType: text("actor_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("audit_events_organization_id_created_at_idx").on(
      t.organizationId,
      t.createdAt,
    ),
    index("audit_events_organization_id_ticket_id_idx").on(
      t.organizationId,
      t.ticketId,
    ),
    index("audit_events_organization_id_entity_idx").on(
      t.organizationId,
      t.entityType,
      t.entityId,
    ),
    foreignKey({
      name: "audit_events_organization_id_ticket_id_fkey",
      columns: [t.organizationId, t.ticketId],
      foreignColumns: [tickets.organizationId, tickets.id],
    }).onDelete("restrict"),
    check(
      "audit_events_actor_type_check",
      sql`${t.actorType} in ('user', 'system')`,
    ),
    check(
      "audit_events_entity_type_check",
      sql`${t.entityType} in ('organization', 'ticket', 'membership', 'invitation')`,
    ),
    check(
      "audit_events_event_type_check",
      sql`${t.eventType} in ('organization.created', 'ticket.created', 'ticket.status_changed', 'ticket.assigned', 'ticket.unassigned', 'ticket.priority_changed')
        or ${t.eventType} like 'membership.%'
        or ${t.eventType} like 'invitation.%'`,
    ),
    check(
      "audit_events_event_entity_type_check",
      sql`(${t.eventType} = 'organization.created' and ${t.entityType} = 'organization')
        or (${t.eventType} like 'ticket.%' and ${t.entityType} = 'ticket')
        or (${t.eventType} like 'membership.%' and ${t.entityType} = 'membership')
        or (${t.eventType} like 'invitation.%' and ${t.entityType} = 'invitation')`,
    ),
    check(
      "audit_events_ticket_reference_check",
      sql`(${t.eventType} like 'ticket.%' and ${t.ticketId} is not null and ${t.entityId} = ${t.ticketId})
        or (${t.eventType} not like 'ticket.%' and ${t.ticketId} is null)`,
    ),
    check(
      "audit_events_organization_reference_check",
      sql`${t.eventType} <> 'organization.created' or ${t.entityId} = ${t.organizationId}`,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "restrict" }),
    ticketId: uuid("ticket_id"),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("notifications_recipient_user_id_created_at_idx").on(
      t.recipientUserId,
      t.createdAt,
    ),
    index("notifications_recipient_user_id_unread_idx")
      .on(t.recipientUserId)
      .where(sql`${t.readAt} is null`),
    index("notifications_organization_id_ticket_id_idx").on(
      t.organizationId,
      t.ticketId,
    ),
    foreignKey({
      name: "notifications_organization_id_ticket_id_fkey",
      columns: [t.organizationId, t.ticketId],
      foreignColumns: [tickets.organizationId, tickets.id],
    }).onDelete("restrict"),
    check("notifications_type_not_blank", sql`btrim(${t.type}) <> ''`),
  ],
);
