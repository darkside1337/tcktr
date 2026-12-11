CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"ticket_id" uuid,
	"actor_user_id" uuid,
	"actor_type" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_events_actor_type_check" CHECK ("actor_type" in ('user', 'system')),
	CONSTRAINT "audit_events_entity_type_check" CHECK ("entity_type" in ('organization', 'ticket', 'membership', 'invitation')),
	CONSTRAINT "audit_events_event_type_check" CHECK ("event_type" in ('organization.created', 'ticket.created', 'ticket.status_changed', 'ticket.assigned', 'ticket.unassigned', 'ticket.priority_changed')
        or "event_type" like 'membership.%'
        or "event_type" like 'invitation.%')
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" text NOT NULL CONSTRAINT "invitations_token_hash_key" UNIQUE,
	"expires_at" timestamp with time zone DEFAULT now() + interval '7 days' NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_role_check" CHECK ("role" in ('admin', 'agent', 'customer')),
	CONSTRAINT "invitations_email_normalized" CHECK ("email" = lower("email"))
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_organization_id_user_id_key" UNIQUE("organization_id","user_id"),
	CONSTRAINT "memberships_organization_id_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "memberships_role_check" CHECK ("role" in ('owner', 'admin', 'agent', 'customer')),
	CONSTRAINT "memberships_status_check" CHECK ("status" in ('active', 'suspended', 'removed', 'deleted_user'))
);
--> statement-breakpoint
CREATE TABLE "message_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"message_id" uuid,
	"uploaded_by" uuid NOT NULL,
	"storage_path" text NOT NULL CONSTRAINT "message_attachments_storage_path_key" UNIQUE,
	"original_filename" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_attachments_status_check" CHECK ("status" in ('pending', 'available', 'expired', 'reclaimed')),
	CONSTRAINT "message_attachments_state_check" CHECK (("status" = 'pending' and "message_id" is null)
        or ("status" = 'available' and "message_id" is not null)
        or ("status" in ('expired', 'reclaimed') and "message_id" is null)),
	CONSTRAINT "message_attachments_content_type_check" CHECK ("content_type" in ('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'text/markdown')),
	CONSTRAINT "message_attachments_size_bytes_check" CHECK ("size_bytes" > 0 and "size_bytes" <= 10485760)
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"visibility" text NOT NULL,
	"body" text NOT NULL,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_organization_id_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "messages_visibility_check" CHECK ("visibility" in ('public', 'internal'))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"recipient_user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"ticket_id" uuid,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_type_not_blank" CHECK (btrim("type") <> '')
);
--> statement-breakpoint
CREATE TABLE "organization_slugs" (
	"slug" text PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" text NOT NULL,
	"slug" text NOT NULL CONSTRAINT "organizations_slug_key" UNIQUE,
	"next_ticket_number" integer DEFAULT 1 NOT NULL,
	"storage_used_bytes" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_name_not_blank" CHECK (btrim("name") <> ''),
	CONSTRAINT "organizations_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "organizations_next_ticket_number_positive" CHECK ("next_ticket_number" > 0),
	CONSTRAINT "organizations_storage_used_bytes_non_negative" CHECK ("storage_used_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"display_name" text NOT NULL,
	"avatar_path" text,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"customer_user_id" uuid NOT NULL,
	"assignee_user_id" uuid,
	"subject" text NOT NULL,
	"status" text NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "tickets_organization_id_number_key" UNIQUE("organization_id","number"),
	CONSTRAINT "tickets_organization_id_id_key" UNIQUE("organization_id","id"),
	CONSTRAINT "tickets_number_positive" CHECK ("number" > 0),
	CONSTRAINT "tickets_version_positive" CHECK ("version" > 0),
	CONSTRAINT "tickets_status_check" CHECK ("status" in ('open', 'in_progress', 'waiting_for_customer', 'resolved', 'closed')),
	CONSTRAINT "tickets_priority_check" CHECK ("priority" in ('low', 'normal', 'high', 'urgent')),
	CONSTRAINT "tickets_subject_not_blank" CHECK (btrim("subject") <> '')
);
--> statement-breakpoint
CREATE INDEX "audit_events_organization_id_created_at_idx" ON "audit_events" ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_organization_id_ticket_id_idx" ON "audit_events" ("organization_id","ticket_id");--> statement-breakpoint
CREATE INDEX "audit_events_organization_id_entity_idx" ON "audit_events" ("organization_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_one_pending_per_email_idx" ON "invitations" ("organization_id","email") WHERE "accepted_at" is null and "revoked_at" is null;--> statement-breakpoint
CREATE INDEX "invitations_organization_id_idx" ON "invitations" ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_one_active_owner_idx" ON "memberships" ("organization_id") WHERE "role" = 'owner' and "status" = 'active';--> statement-breakpoint
CREATE INDEX "memberships_user_id_idx" ON "memberships" ("user_id");--> statement-breakpoint
CREATE INDEX "message_attachments_organization_id_message_id_idx" ON "message_attachments" ("organization_id","message_id");--> statement-breakpoint
CREATE INDEX "message_attachments_status_idx" ON "message_attachments" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_idempotency_idx" ON "messages" ("organization_id","ticket_id","author_user_id","idempotency_key") WHERE "idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "messages_organization_id_ticket_id_created_at_idx" ON "messages" ("organization_id","ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_recipient_user_id_created_at_idx" ON "notifications" ("recipient_user_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_organization_id_ticket_id_idx" ON "notifications" ("organization_id","ticket_id");--> statement-breakpoint
CREATE INDEX "organization_slugs_organization_id_idx" ON "organization_slugs" ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_idempotency_idx" ON "tickets" ("organization_id","customer_user_id","idempotency_key") WHERE "idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "tickets_organization_id_status_idx" ON "tickets" ("organization_id","status");--> statement-breakpoint
CREATE INDEX "tickets_organization_id_assignee_user_id_idx" ON "tickets" ("organization_id","assignee_user_id");--> statement-breakpoint
CREATE INDEX "tickets_organization_id_customer_user_id_idx" ON "tickets" ("organization_id","customer_user_id");--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_profiles_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id","ticket_id") REFERENCES "tickets"("organization_id","id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_profiles_id_fkey" FOREIGN KEY ("invited_by") REFERENCES "profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_profiles_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_uploaded_by_profiles_id_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_organization_id_message_id_fkey" FOREIGN KEY ("organization_id","message_id") REFERENCES "messages"("organization_id","id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_author_user_id_profiles_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id","ticket_id") REFERENCES "tickets"("organization_id","id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_profiles_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organization_id_ticket_id_fkey" FOREIGN KEY ("organization_id","ticket_id") REFERENCES "tickets"("organization_id","id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "organization_slugs" ADD CONSTRAINT "organization_slugs_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_customer_user_id_fkey" FOREIGN KEY ("organization_id","customer_user_id") REFERENCES "memberships"("organization_id","user_id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_assignee_user_id_fkey" FOREIGN KEY ("organization_id","assignee_user_id") REFERENCES "memberships"("organization_id","user_id") ON DELETE RESTRICT;