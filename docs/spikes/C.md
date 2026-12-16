# Spike C — Storage, quota & Realtime notifications

**C storage verdict:** PASS (local only)
**TQ-19 result: Branch B**
**C Realtime verdict:** PASS (local only)
**Run:** 2026-12-15 (storage) · 2026-12-16 (Realtime)
**Project:** local Supabase stack only (`127.0.0.1:54321`); no hosted Storage, no hosted database and no hosted proof claimed
**Endpoint:** Storage `http://127.0.0.1:54321/storage/v1` (storage-api `1.106.5`); database `127.0.0.1:54322`

## Question

Does a production-shaped signed upload work without a `storage.objects` `INSERT` policy for `authenticated` (`TQ-19` run (a)) or only with one (`TQ-19` run (b))? What is the exact caller/upload wire shape for P3, the signed-upload token TTL, reuse/overwrite behaviour, direct unsigned `PUT` rejection, private-bucket denial, signed download and the `HEAD` + ranged `GET` behaviour `inspectStoredObject` depends on?

The storage half is recorded below. The Realtime publication/channel half was run later by S-09 and is recorded in [C Realtime half](#c-realtime-half-s-09-t1) at the end of this file.

## Setup

The local stack was running from the stock configuration with `storage.enabled: false` and `realtime.enabled: false`. The spike test was written and run once against that stock stack first ([spike-c-storage.integration.test.ts](../../lib/storage/tests/spike-c-storage.integration.test.ts)):

- Command: `pnpm run test:integration lib/storage/tests/spike-c-storage.integration.test.ts`
- Observed red: `local Storage is unreachable or disabled at http://127.0.0.1:54321/storage/v1: name resolution failed`. The local guard and imports passed; `/storage/v1/version` returned HTTP `503` with `{"message":"name resolution failed"}`. No temporary user, bucket or policy had been created.

`supabase/config.jsonc` then set `storage.enabled: true` (leaving `realtime.enabled: false` and the other storage defaults unchanged). The local stack was restarted once from the feat-based worktree with `pnpm run db:stop && pnpm run db:start` (no `db:reset` or `db:env`). Verification: `/storage/v1/version` returned `200` with body `1.106.5`, `/storage/v1/status` returned `200`, and a direct database `select 1` connected.

The test is local-only: it rejects any Supabase or database host other than `localhost`/`127.0.0.1`. It creates a temporary confirmed email/password auth user through the local admin client, signs in through a publishable-key client with `signInWithPassword`, and asserts the resulting real user JWT has `role = authenticated`, `aud = authenticated` and `sub` equal to the created user. It creates a temporary private bucket named `spike-c-<uuid>` (asserted not `attachments`), `public = false`, `file_size_limit = 10485760` (10 MB). The test never creates, reads or deletes the slice `attachments` bucket.

## Production-shaped mint and upload

### Mint caller shape

Caller: `createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)` after `signInWithPassword`, then `client.storage.from(tempBucket).createSignedUploadUrl(path, { upsert: false })`.

- Request: `POST http://127.0.0.1:54321/storage/v1/object/upload/sign/<temp-bucket>/<uuid>`
- Headers: `apikey: <publishable key>`, `authorization: Bearer <real user JWT>`, `content-type: application/json`
- Body: `{}`
- Response: absolute signed URL `http://127.0.0.1:54321/storage/v1/object/upload/sign/<temp-bucket>/<uuid>?token=<signed-upload-token>`; the returned token matches the URL's `token` parameter.
- Token payload is a JWT containing `owner`, `url`, `upsert: false`, `scope: "upload"`, `iat` and `exp`; **`ttlSeconds = 7200`** (2 hours).

### Browser-equivalent upload shape (pinned for P3)

`PUT` to the absolute signed URL returned above, with:

- Headers: `apikey: <publishable key>`, `authorization: Bearer <real user JWT>`, `x-upsert: false`, and `content-type: multipart/form-data; boundary=<generated>`
- Body: multipart `FormData` with `cacheControl = 3600` and the file in the empty-name field (`""`) as `File(name="probe.png", type="image/png", size=40)`, matching the installed `@supabase/storage-js@2.120.0` `uploadToSignedUrl` convention (field order `cacheControl` then the empty-name file field).
- Successful response: HTTP `200`, body `{"Key":"<temp-bucket>/<uuid>","version":"<uuid>"}`, stored bytes match the uploaded 40-byte PNG probe via the admin client.

Optional P0 note: for a separate target, `PUT` with only `apikey` + the signed token (no `Authorization` header) also returned `200` and stored matching bytes, because the signed upload route verifies the token and uploads as superuser. P3 still always sends the pinned production shape above with the user `Authorization` header.

## TQ-19 two-run result

Both production-shaped runs used the publishable/anon-key client carrying the real user JWT. `pg_policies` for `storage.objects` was `[]` before run (a).

| Run                                                          | Mint                                                                  | Upload                                 | Result   |
| ------------------------------------------------------------ | --------------------------------------------------------------------- | -------------------------------------- | -------- |
| (a) no `storage.objects` `INSERT` policy                     | `StorageApiError` `403`: `new row violates row-level security policy` | not reached — no signed URL was minted | **fail** |
| (b) temporary permissive `INSERT` policy for `authenticated` | `200`, absolute signed URL, token TTL 7200 s                          | `200`, stored 40 bytes matched         | **pass** |

Temporary policy for run (b): a uniquely named permissive policy on `storage.objects` `FOR INSERT TO authenticated WITH CHECK (bucket_id = '<temp-bucket>')`; it was dropped immediately after run (b).

**TQ-19 result: Branch B.** Run (a) failed and run (b) passed, so the deterministic rule gives Branch B: P2's migration adds only the narrow `INSERT` policy on `storage.objects` scoped to the caller's server-generated pending path (`private.can_upload_attachment(p_object_name)`), never a blanket org-wide write. This is local evidence only; hosted Storage proof is unclaimed.

## Direct unsigned `PUT` matrix

After the temporary policy was dropped, direct `PUT` requests to `/storage/v1/object/<temp-bucket>/<path>` with `apikey` + user `Authorization: Bearer <real user JWT>` + `content-type: image/png` + bytes were all rejected with HTTP `400` and body `{"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy","code":"AccessDenied"}`:

| Target path                                                               | Result                                 |
| ------------------------------------------------------------------------- | -------------------------------------- |
| Unreserved random UUID                                                    | Rejected `400` / JSON `403` RLS denied |
| Another temporary user's path (minted for a second confirmed temp user)   | Rejected `400` / JSON `403` RLS denied |
| Pending path whose signed target is no longer valid (consumed token path) | Rejected `400` / JSON `403` RLS denied |
| Verified object path with `x-upsert: true`                                | Rejected `400` / JSON `403` RLS denied |

Caveat: the signed-upload token TTL is 7200 s, so a true time-expired token was not waited out. The "expired pending path" probe used the consumed/no-longer-valid pending target path; a direct `PUT` carries no signed target and is rejected by RLS for every path in the temporary bucket.

## Reuse and overwrite

Against the verified object's path using its consumed signed upload URL:

| Attempt                                                                 | Result                                                                              |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Second `PUT` on the consumed signed token, `x-upsert: false`, new bytes | HTTP `400`, JSON `409` `Duplicate` `The resource already exists` `KeyAlreadyExists` |
| Second `PUT` on the consumed signed token, `x-upsert: true`, new bytes  | HTTP `400`, JSON `409` `Duplicate` `The resource already exists` `KeyAlreadyExists` |
| Direct unsigned `PUT` with `x-upsert: true`                             | HTTP `400`, JSON `403` RLS denied                                                   |
| Stored bytes after all attempts                                         | Unchanged; admin download still matches the original 40-byte PNG probe              |

No overwrite occurred; single-use/`upsert: false` held in both attempts.

## Private bucket and signed download

- Public URL shape `/storage/v1/object/public/<temp-bucket>/<path>?download=probe.png`: no-auth request and `apikey`-only request both returned HTTP `400` with JSON `404` `Bucket not found` (`NoSuchBucket`).
- Authenticated direct `GET /storage/v1/object/<temp-bucket>/<path>` with the user JWT returned HTTP `400` with JSON `404` `Object not found` (`NoSuchKey`).
- User-scoped `createSignedUrl` returned `StorageApiError` `404` `Object not found` (no `SELECT` policy on the temporary bucket).
- Admin secret client `createSignedUrl(path, 60, { download: "probe.png" })` returned an absolute `/storage/v1/object/sign/<temp-bucket>/<path>?token=<jwt>&download=probe.png` URL with token TTL `60` s. `GET` returned HTTP `200`, `content-disposition: attachment; filename=probe.png; filename*=UTF-8''probe.png`, `content-type: image/png`, `content-length: 40`, and the exact 40 uploaded bytes.

## `HEAD` and ranged `GET` for `inspectStoredObject`

Both were exercised through the signed download URL:

- `HEAD` → HTTP `200`, `content-length: 40`, `content-type: image/png`, `accept-ranges: bytes`, `etag`.
- `GET` with `Range: bytes=0-7` → HTTP `206`, `content-range: bytes 0-7/40`, `content-length: 8`, `content-type: image/png`, body prefix hex `89504e470d0a1a0a` (PNG magic bytes).

`HEAD` + ranged `GET`/`206` supports the planned `inspectStoredObject` length and leading-byte check; no fallback is needed.

## Cleanup

The test performs cleanup in `finally`: drops the temporary policy, empties and deletes the temporary bucket, and deletes both temporary auth users. Verification after the final run showed `storage.buckets` empty, `storage.objects` count `0`, no policies on `storage.objects`, `auth.users` with `spike-c-%` count `0`, and no leftover spike profiles. The slice `attachments` bucket was never touched (the local bucket list was empty before and after).

## What is local and what is unclaimed

- **Local only:** all Storage transport, TQ-19, TTL/reuse, direct-PUT, private-denial, signed-download and inspection evidence above, on the local stack with the temporary `spike-c-<uuid>` bucket.
- **Unclaimed:** hosted Storage behaviour and hosted proof for TQ-19 or quota. The Realtime half of Spike C is recorded separately above. No product code, migration, bucket-policy migration or Realtime config was changed in this phase.

## C Realtime half (S-09 T1)

**Verdict:** PASS (local only)
**Run:** 2026-12-16
**Project:** local Supabase stack only (`127.0.0.1:54321` Realtime, `127.0.0.1:54322` database); no hosted project
**Test:** [realtime.integration.test.ts](../../features/notifications/tests/realtime.integration.test.ts) (local-only guard)
**Fixture:** throwaway SQL in `/tmp/opencode/s-09-t1-fixture.sql`, applied and reverted during the spike (never committed; T2 owns the durable migration)

### Question

Can `public.notifications` join `supabase_realtime`, do two users receive only their own rows through the browser-shaped supabase-js client, what exactly does the `postgres_changes` event carry, does a private channel for `postgres_changes` need a `realtime.messages` policy, is a removed member's re-query empty, and does re-querying after re-subscribing recover a missed row?

### Setup

- `supabase/config.jsonc` has `realtime.enabled: true` (T0). The Supabase CLI is 3.6.0 and exposes no private-channels config key; `private` is a per-channel client option (`config.private`).
- `supabase_realtime` already existed with zero member tables (T0 probe: `/tmp/opencode/s-09-t0-publication-probe.txt`), and `wal_level = logical`.
- The fixture added `public.notifications` to the publication, granted `authenticated` SELECT on it, granted EXECUTE on the four `private` helpers the candidate policy calls, created a SELECT policy shaped like the planned one (`recipient = current_user_id`, active staff/customer, ticket visibility), and (for the private-channel probe) a throwaway `realtime.messages` SELECT policy. Everything was reverted afterwards; a follow-up query showed the publication empty again, only the two original `notifications` policies, no `realtime.messages` policies, no `authenticated` grants and the original function ACLs.
- Three confirmed, signed-in users were created through the local admin API: Alice and Bob active staff (`owner`/`agent`) in one organisation, Carol an active customer (the ticket's customer). The test wrote notifications as `postgres` and read them as the users.

### Publication membership

`alter publication supabase_realtime add table public.notifications` succeeded (the publication is owned by `postgres`), and `pg_publication_tables` listed `supabase_realtime public.notifications`. The test asserts that membership, so a missing publication fails instead of silently passing.

Realtime does not watch the publication instantly: its poller runs on a roughly three-minute cycle (`ReplicationPoller's publication went from 0 to 3 tables` / `from 3 to 0 tables` lines in `/tmp/opencode/s-09-t1-realtime-container.log`), and a delivery attempt before the poll received nothing. Restarting the Realtime container makes discovery immediate; the recorded green run below restarts it after applying the fixture. T2's migration therefore needs Realtime to pick the change up (poll or restart) before delivery works locally.

### Two-user delivery

Both users subscribed with `postgres_changes` `INSERT` on `public.notifications`, filter `recipient_user_id=eq.<their id>`, `wait: true`:

| Insert for | Alice received | Bob received |
| ---------- | -------------- | ------------ |
| Alice      | 1              | 0            |
| Bob        | still 1        | 1            |

So the recipient filter and RLS both hold: neither user sees the other's row. A customer's row was visible to Carol through the ordinary REST re-query, and after her membership status changed to `removed` the same re-query returned `[]`.

### Observed event payload

Recorded verbatim from the delivered INSERT:

```json
{
  "schema": "public",
  "table": "notifications",
  "commit_timestamp": "2026-12-16T13:43:55.737Z",
  "eventType": "INSERT",
  "new": {
    "id": "<uuid>",
    "type": "ticket.assigned",
    "payload": { "ticketId": "<uuid>", "eventId": "<uuid>" },
    "read_at": null,
    "ticket_id": "<uuid>",
    "created_at": "2026-12-16T13:43:55.737366+00:00",
    "organization_id": "<uuid>",
    "recipient_user_id": "<uuid>"
  },
  "old": {},
  "errors": null
}
```

Postgres Changes sends the full notification row, not identifiers only: `new` has every column, including the `payload` jsonb (which itself holds only `ticketId` and `eventId`). No message body or internal-note text exists in the row, but the client must still treat the event as a refresh signal and never render it (ADR-0009). `old` is empty for INSERT and `errors` is `null`.

### Private channels and `realtime.messages`

`realtime.messages` has RLS enabled and no policies. Subscribing to a channel with `config.private: true` for `postgres_changes`:

| `realtime.messages` policy           | Subscribe result | Delivery         |
| ------------------------------------ | ---------------- | ---------------- |
| none                                 | `CHANNEL_ERROR`  | none             |
| throwaway SELECT for `authenticated` | `SUBSCRIBED`     | INSERT delivered |

The Realtime log for the failure: `Unauthorized: You do not have permissions to read from this Channel topic: <topic>`. So yes: a private channel needs a `realtime.messages` policy (the join itself is rejected without one); a public channel needs none. The probe used `using (true)`, so the minimal safe policy shape is not claimed here.

### Reconnect refetch

After Alice's channel was unsubscribed, a notification was written, then Alice re-subscribed. The re-query returned both the earlier row and the missed one. A late WAL event for the missed row also arrived after re-subscribing, so events are not a reliable gap indicator: the client must re-query on every (re)subscribe and treat every event as an idempotent refresh signal.

### Evidence

| Run                         | Command                                                                                                | Result                                                                                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Red, no fixture             | `pnpm exec vitest run --project integration features/notifications/tests/realtime.integration.test.ts` | 5 failed (publication empty, channel errors, REST `42501`) — `/tmp/opencode/s-09-t1-red.log`                                                                                                                         |
| Green, fixture applied      | same                                                                                                   | 5 passed after restarting the Realtime container — `/tmp/opencode/s-09-t1-green-final.log`                                                                                                                           |
| Full suite, fixture applied | `pnpm run test:integration -- features/notifications/tests/realtime.integration.test.ts`               | 412/413 passed; the one failure is the attachment helper allowlist test reacting to the fixture's temporary `authenticated` EXECUTE grants, not to a product change — `/tmp/opencode/s-09-t1-verify-integration.log` |

The two T1 rows record the five cases that existed in that run; the sixth case, denying a private topic that is not the caller's, was added later in `54451c4`.

Note: with the literal `--`, Vitest receives the path after `--` as a pass-through argument, so the command runs the whole integration project instead of filtering to one file.

### What is local and what is unclaimed

- **Local only:** publication membership, two-user filtered delivery, the payload above, the private-channel policy requirement, the removed-member re-query and reconnect refetch, all against the local stack.
- **Unclaimed:** hosted Realtime; automatic transport reconnection after a network drop (the test re-subscribes explicitly); channel auth refresh at JWT expiry; the minimal `realtime.messages` policy (the probe used `using (true)`); delivery to a member removed after the channel joined (only the re-query authority is proven); and `postgres_changes` for tables other than `notifications`.
- **Depends on T2:** the committed test needs the publication membership, the `authenticated` SELECT policy and grant, and (if T4 uses private channels) the `realtime.messages` policy from T2's migration; it fails until they exist.

## References

[SPEC §12](../SPEC.md#12-storage-design--baseline--od-12-d2), [§20 Spike C](../SPEC.md#spike-c--storage-quota--realtime-notifications), [§21 TQ-09/TQ-19](../SPEC.md#21-open-technical-questions), [ADR-0008](../adr/0008-attachment-lifecycle-and-upload.md), [ADR-0011](../adr/0011-quota-failure-direction.md), [ADR-0009](../adr/0009-notification-delivery.md), [S-08 plan P0](../plans/S-08.md), [S-09 plan T1](../plans/S-09.md), [spike-c-storage.integration.test.ts](../../lib/storage/tests/spike-c-storage.integration.test.ts), [realtime.integration.test.ts](../../features/notifications/tests/realtime.integration.test.ts).
