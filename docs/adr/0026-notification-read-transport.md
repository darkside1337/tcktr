---
id: ADR-0026
title: Notification read transport and refresh coalescing
status: Accepted
date: 2026-12-19
deciders: project owner
supersedes: none
affects: [SPEC §13, SPEC §14]
---

## Context

ADR-0022 settled delivery: Realtime is only a signal, and the bell re-reads
under RLS. The read itself was still two Next Server Actions
(`listNotificationsAction`, `getUnreadCountsAction`) called from the client on
mount, on first join, on reconnect, after channel-auth refresh and on every
Realtime event. Next serializes Server Actions per client, so a burst of
signals (mark-all emits one UPDATE per row) queued behind each other, and the
mount/join/auth triggers could each start their own read before the previous
one settled. Mark-read and mark-all additionally called
`revalidatePath("/", "layout")`, which purges the whole client cache and
re-renders the layout for a change the bell already applies optimistically.

## Options considered

- **Keep the Server Actions and only debounce Realtime events.** Rejected: the
  serialization is the bottleneck, and mount/join/auth still race.
- **Pass the first notification page from the layout as RSC data.** Rejected
  as the only fix: it removes one read but every navigation pays a list query,
  and refreshes (the burst source) still need a transport. The count seed
  already comes from the server render and is kept.
- **A GET Route Handler for reads** (chosen): plain parallel HTTP, abortable,
  cacheable-never, and the same request cookies and RLS-scoped query functions
  as the actions. Server Actions remain for the mutations.
- **Keep `revalidatePath("/", "layout")` for read marks.** Rejected: the layout
  count is a client-corrected seed; the purge costs a full router refresh for
  no data the bell does not re-read itself. A narrower path would still not
  cover the bell on `/organisations` or `/invite/[token]`.

## Decision

1. **Read path.** `GET /api/notifications` serves `resource=list` (limit and
   optional keyset cursor) and `resource=counts` (optional organisation). It is
   `force-dynamic`, authenticates the request-cookied Supabase SSR session with
   `requireUser`, and runs `listNotifications`/`getUnreadCounts` through
   `withUserTransaction`, so P-8/P-20 RLS remains the only row boundary. Every
   response, including 401/400, carries `no-store` caching headers (SPEC §14).
2. **Coalescing.** One trailing scheduler with a single-flight guard and
   merged options serves mount baseline, first join, reconnect, auth refresh
   and Realtime events. Silent triggers stay silent unless an announcing event
   merged with them.
3. **Supersession.** Each read aborts the previous one and carries a request
   id; a mark-read aborts the in-flight read before applying its optimistic
   update, so a stale response can never resurrect a dot or count.
4. **Revalidation.** Mark-read and mark-all return their changed count and do
   not call `revalidatePath`. The bell's authoritative state comes from its own
   re-query; the server-rendered count is only an initial seed.
5. **Tests.** Read-action tests moved to the Route Handler tests
   (`notifications-route.test.ts`) plus the client-read tests; the mark-action
   tests now assert the absence of layout revalidation. The E2E failure-path
   test blocks the GET instead of an action POST with the same assertions.

## Consequences

- Reads are no longer serialized, and duplicate triggers collapse to one
  request; a superseded request is cancelled rather than merely ignored.
- A new authenticated endpoint exists. It exposes only what the same user's RLS
  already returns, and no response may be cached.
- The initial count can be briefly stale after a mark-read until the next
  mount/refresh, because the layout is no longer revalidated. The bell
  corrects it from RLS; nothing else renders notification state server-side.
- Realtime revocation lag (ADR-0022, D6) is unchanged: the GET re-read revokes
  immediately, delivery can still lag until JWT expiry.
