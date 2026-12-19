import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createIntegrationRun,
  type AuthenticatedTestUser,
} from "@/tests/support/integration-run";
import {
  notificationsRealtimeFilter,
  notificationsRealtimeTopic,
} from "@/features/notifications/realtime";

// Spike C (Realtime half) for S-09. Local-only evidence for the
// supabase_realtime publication, two-user delivery through the browser-shaped
// supabase-js client, the observed postgres_changes payload, private-channel
// authorization, a removed member's re-query and reconnect refetching.
//
// The durable migrations own the publication membership, the notifications
// SELECT policy and the realtime.messages topic policy. A missing publication
// or policy fails here by design: it must never pass silently.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Spike C Realtime needs ${name}; run from the test env`);
  }
  return value;
}

function assertLocalValue(name: string, value: string): void {
  let host: string;
  try {
    host = new URL(value).hostname.replace(/^\[|\]$/g, "");
  } catch {
    throw new Error(`${name} is not a valid URL; refusing to run Spike C`);
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${name} points at non-local host ${host}; Spike C Realtime only runs against localhost/127.0.0.1`,
    );
  }
}

const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
assertLocalValue("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
const publishableKey = requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
assertLocalValue("DIRECT_DATABASE_URL", directDatabaseUrl);

const run = createIntegrationRun("s09-realtime");

const ids = {
  organization: run.uuid(),
  slug: run.slug("realtime-org"),
  ticket: run.uuid(),
  membershipAlice: run.uuid(),
  membershipBob: run.uuid(),
  membershipCarol: run.uuid(),
} as const;

type PostgresChangeEvent = {
  eventType: string;
  schema: string;
  table: string;
  commit_timestamp: string;
  errors: string[] | null;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
};

type ChannelProbe = {
  channel: RealtimeChannel;
  events: PostgresChangeEvent[];
  status: string;
};

let postgres: pg.Client;
let alice: AuthenticatedTestUser;
let bob: AuthenticatedTestUser;
let carol: AuthenticatedTestUser;

async function insertNotification(recipientUserId: string): Promise<{
  id: string;
  eventId: string;
}> {
  const id = run.uuid();
  const eventId = run.uuid();
  run.track("notifications", id);
  await postgres.query(
    `insert into public.notifications
       (id, recipient_user_id, organization_id, ticket_id, type, payload)
     values ($1, $2, $3, $4, 'ticket.assigned', $5::jsonb)`,
    [
      id,
      recipientUserId,
      ids.organization,
      ids.ticket,
      JSON.stringify({ ticketId: ids.ticket, eventId }),
    ],
  );
  return { id, eventId };
}

async function subscribeToNotifications(
  client: SupabaseClient,
  userId: string,
  options: {
    name: string;
    privateChannel?: boolean;
    topic?: string;
    statusTimeoutMs?: number;
  },
): Promise<ChannelProbe> {
  const events: PostgresChangeEvent[] = [];
  const channel = client.channel(
    options.topic ?? `s09-t1-${run.id}-${options.name}`,
    {
      config: {
        private: options.privateChannel ?? false,
        postgres_changes_options: { wait: true, timeout: 10000 },
      },
    },
  );
  channel.on(
    "postgres_changes",
    {
      event: "INSERT",
      schema: "public",
      table: "notifications",
      filter: notificationsRealtimeFilter(userId),
    },
    (payload) => {
      events.push(payload as unknown as PostgresChangeEvent);
    },
  );

  const status = await new Promise<string>((resolve) => {
    const timer = setTimeout(
      () => resolve("LOCAL_TIMEOUT"),
      options.statusTimeoutMs ?? 25000,
    );
    channel.subscribe((state) => {
      if (
        state === "SUBSCRIBED" ||
        state === "CHANNEL_ERROR" ||
        state === "TIMED_OUT"
      ) {
        clearTimeout(timer);
        resolve(state);
      }
    });
  });

  return { channel, events, status };
}

async function waitForEvent(
  probe: ChannelProbe,
  notificationId: string,
): Promise<void> {
  await vi.waitFor(
    () =>
      expect(
        probe.events.some((event) => event.new.id === notificationId),
      ).toBe(true),
    { timeout: 15_000, interval: 100 },
  );
}

// Fail fast when the local Realtime service is down instead of letting each
// case burn its full status timeout.
async function assertRealtimeHealthy(client: SupabaseClient): Promise<void> {
  const channel = client.channel(`s09-t1-${run.id}-health`);
  try {
    const state = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve("LOCAL_TIMEOUT"), 5_000);
      channel.subscribe((status) => {
        if (
          status === "SUBSCRIBED" ||
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT"
        ) {
          clearTimeout(timer);
          resolve(status);
        }
      });
    });
    if (state !== "SUBSCRIBED") {
      throw new Error(
        `Realtime health probe failed (${state}); the local Supabase Realtime service is unavailable`,
      );
    }
  } finally {
    await channel.unsubscribe(1_000);
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  alice = await run.createAuthenticatedUser({ key: "alice-staff" });
  bob = await run.createAuthenticatedUser({ key: "bob-staff" });
  carol = await run.createAuthenticatedUser({ key: "carol-customer" });

  await assertRealtimeHealthy(alice.client);

  run.trackOrganization(ids.organization);
  run.track("organization_slugs", ids.slug);
  run.track("memberships", ids.membershipAlice);
  run.track("memberships", ids.membershipBob);
  run.track("memberships", ids.membershipCarol);
  run.track("tickets", ids.ticket);

  await postgres.query(
    `insert into public.profiles (id, display_name) values
       ($1, 'Alice Staff'),
       ($2, 'Bob Staff'),
       ($3, 'Carol Customer')`,
    [alice.id, bob.id, carol.id],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values ($1, 'Realtime Spike Org', $2)`,
    [ids.organization, ids.slug],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values ($1, $2)`,
    [ids.slug, ids.organization],
  );
  await postgres.query(
    `insert into public.memberships (id, organization_id, user_id, role, status) values
       ($1, $4, $5, 'owner', 'active'),
       ($2, $4, $6, 'agent', 'active'),
       ($3, $4, $7, 'customer', 'active')`,
    [
      ids.membershipAlice,
      ids.membershipBob,
      ids.membershipCarol,
      ids.organization,
      alice.id,
      bob.id,
      carol.id,
    ],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, assignee_user_id, subject, status)
     values ($1, $2, 1, $3, $4, 'Realtime spike ticket', 'open')`,
    [ids.ticket, ids.organization, carol.id, alice.id],
  );
});

afterAll(async () => {
  for (const user of [alice, bob, carol]) {
    await user?.client.realtime.disconnect();
  }
  await run.cleanup({ db: postgres });
  await postgres?.end();
});

describe("Spike C Realtime half", () => {
  it("public.notifications is a member of the supabase_realtime publication", async () => {
    const { rows } = await postgres.query<{ tablename: string }>(
      `select tablename
         from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'notifications'`,
    );
    expect(rows.map((row) => row.tablename)).toEqual(["notifications"]);
  });

  it("delivers an insert to its recipient only, as the full row", async () => {
    const aliceProbe = await subscribeToNotifications(alice.client, alice.id, {
      name: "alice-public",
    });
    const bobProbe = await subscribeToNotifications(bob.client, bob.id, {
      name: "bob-public",
    });
    try {
      expect(aliceProbe.status).toBe("SUBSCRIBED");
      expect(bobProbe.status).toBe("SUBSCRIBED");

      const toAlice = await insertNotification(alice.id);
      await waitForEvent(aliceProbe, toAlice.id);

      // toBob is also the ordered sentinel on Bob's channel: any leak of
      // Alice's insert to Bob would arrive before Bob's own insert.
      const toBob = await insertNotification(bob.id);
      await waitForEvent(bobProbe, toBob.id);
      expect(bobProbe.events.map((item) => item.new.id)).toEqual([toBob.id]);

      // Alice's sentinel proves Bob's insert never reached her, and that her
      // first event was not duplicated.
      const aliceSentinel = await insertNotification(alice.id);
      await waitForEvent(aliceProbe, aliceSentinel.id);
      expect(aliceProbe.events.map((item) => item.new.id)).toEqual([
        toAlice.id,
        aliceSentinel.id,
      ]);

      const event = aliceProbe.events[0];
      expect(event.schema).toBe("public");
      expect(event.table).toBe("notifications");
      expect(event.eventType).toBe("INSERT");
      expect(event.new.id).toBe(toAlice.id);
      expect(event.new.type).toBe("ticket.assigned");
      // The observed payload is recorded verbatim for docs/spikes/C.md.
      console.log(
        "observed postgres_changes INSERT payload:",
        JSON.stringify(event, null, 2),
      );
      // Honest record of the payload shape: every notification column is
      // sent, including the `payload` jsonb, because Postgres Changes sends
      // the row. The client still treats it as an identifier-only signal.
      expect(Object.keys(event.new).sort()).toEqual([
        "created_at",
        "id",
        "organization_id",
        "payload",
        "read_at",
        "recipient_user_id",
        "ticket_id",
        "type",
      ]);
      expect(event.new.payload).toEqual({
        ticketId: ids.ticket,
        eventId: toAlice.eventId,
      });
      expect(event.new.recipient_user_id).toBe(alice.id);
      expect(bobProbe.events[0].new.id).toBe(toBob.id);
    } finally {
      await aliceProbe.channel.unsubscribe();
      await bobProbe.channel.unsubscribe();
    }
  });

  it("hides a notification from a member removed after it was written", async () => {
    const notification = await insertNotification(carol.id);

    const before = await carol.client
      .from("notifications")
      .select("id")
      .eq("id", notification.id);
    expect(before.error).toBeNull();
    expect(before.data?.map((row) => row.id)).toEqual([notification.id]);

    try {
      await postgres.query(
        `update public.memberships set status = 'removed' where id = $1`,
        [ids.membershipCarol],
      );

      const after = await carol.client
        .from("notifications")
        .select("id")
        .eq("id", notification.id);
      expect(after.error).toBeNull();
      expect(after.data).toEqual([]);
    } finally {
      await postgres.query(
        `update public.memberships set status = 'active' where id = $1`,
        [ids.membershipCarol],
      );
    }
  });

  it("recovers a missed insert by re-querying after re-subscribing", async () => {
    const first = await subscribeToNotifications(alice.client, alice.id, {
      name: "alice-reconnect-1",
    });
    expect(first.status).toBe("SUBSCRIBED");
    const seen = await insertNotification(alice.id);
    await vi.waitFor(() => expect(first.events.length).toBeGreaterThan(0), {
      timeout: 15_000,
      interval: 100,
    });
    await first.channel.unsubscribe();

    // Written while no channel is connected. Whether the WAL event still
    // arrives late is timing-dependent, so the re-query is the authoritative
    // recovery path.
    const missed = await insertNotification(alice.id);

    const second = await subscribeToNotifications(alice.client, alice.id, {
      name: "alice-reconnect-2",
    });
    try {
      expect(second.status).toBe("SUBSCRIBED");
      // A sentinel inserted after re-subscribing orders any late WAL event for
      // the missed row ahead of it: the client must not rely on that event,
      // which is why every event is only a refresh signal.
      const sentinel = await insertNotification(alice.id);
      await waitForEvent(second, sentinel.id);
      const lateEvents = second.events.filter(
        (item) => item.new.id !== sentinel.id,
      );
      console.log(`events received after re-subscribing: ${lateEvents.length}`);

      const refetched = await alice.client
        .from("notifications")
        .select("id")
        .in("id", [seen.id, missed.id]);
      expect(refetched.error).toBeNull();
      expect(refetched.data?.map((row) => row.id).sort()).toEqual(
        [seen.id, missed.id].sort(),
      );
    } finally {
      await second.channel.unsubscribe();
    }
  });

  it("delivers postgres_changes on the caller's own private topic", async () => {
    const probe = await subscribeToNotifications(alice.client, alice.id, {
      name: "alice-private",
      privateChannel: true,
      topic: notificationsRealtimeTopic(alice.id, `s09t1${run.id}`),
    });
    try {
      expect(probe.status).toBe("SUBSCRIBED");
      await insertNotification(alice.id);
      await vi.waitFor(() => expect(probe.events.length).toBeGreaterThan(0), {
        timeout: 15_000,
        interval: 100,
      });
    } finally {
      await probe.channel.unsubscribe();
    }
  });

  it("rejects a private channel whose topic is not the caller's", async () => {
    // The erroring channels back off and rejoin on alice's socket; keep the
    // sentinel observer on its own socket so their retries do not stall it.
    const observerClient = createClient(supabaseUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    let observer: ChannelProbe | undefined;
    let foreign: ChannelProbe | undefined;
    let unrelated: ChannelProbe | undefined;
    try {
      const signedIn = await observerClient.auth.signInWithPassword({
        email: alice.email,
        password: alice.password,
      });
      expect(signedIn.error).toBeNull();
      observer = await subscribeToNotifications(observerClient, alice.id, {
        name: "alice-private-observer",
      });

      const denied = await Promise.all([
        subscribeToNotifications(alice.client, alice.id, {
          name: "alice-private-foreign",
          privateChannel: true,
          topic: notificationsRealtimeTopic(bob.id, `s09t1${run.id}`),
        }),
        subscribeToNotifications(alice.client, alice.id, {
          name: "alice-private-unrelated",
          privateChannel: true,
          topic: `s09-t1-${run.id}-not-a-notification-topic`,
        }),
      ]);
      foreign = denied[0];
      unrelated = denied[1];

      console.log(
        `private topic denials: foreign=${foreign.status} unrelated=${unrelated.status}`,
      );
      expect(foreign.status).toBe("CHANNEL_ERROR");
      expect(unrelated.status).toBe("CHANNEL_ERROR");
      expect(observer.status).toBe("SUBSCRIBED");
      await insertNotification(alice.id);
      const sentinel = await insertNotification(alice.id);
      await waitForEvent(observer, sentinel.id);
      expect(foreign.events).toHaveLength(0);
      expect(unrelated.events).toHaveLength(0);
    } finally {
      await foreign?.channel.unsubscribe();
      await unrelated?.channel.unsubscribe();
      await observer?.channel.unsubscribe();
      await observerClient.realtime.disconnect();
    }
  });
});
