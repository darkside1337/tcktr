---
id: ADR-0021
title: Authenticated direct attachment uploads and daily cleanup
status: Accepted
date: 2026-12-15
deciders: project owner
supersedes: ADR-0008
affects: [SPEC §6.2, SPEC §6.5, SPEC §8.7, SPEC §12, SPEC §17, SPEC §21]
---

## Context

The post-R2 independent audit empirically reproduced a High storage-risk flaw
in ADR-0008's short-lived signed-upload URL: the signed URL is a stateless
7200 s bearer JWT checked at mint time, not revoked on delete, and reusable.
After a remove or rejected verification deleted an object and reclaimed its
row (quota `0`), re-`PUT`ting the same signed URL recreated an orphan object
that the database did not count toward the organisation quota. The signed
upload API also has no per-URL revocation, single-use option, caller-controlled
TTL, or size/MIME binding (see `docs/spikes/C.md` and the audit research in
`/tmp/opencode/s08-high-research.md`). The owner approved replacing the
signed-upload-URL transport with authenticated direct uploads.

## Options considered

- Keep signed upload URLs and defer deletion/quota release until token expiry
  plus grace, reserve the maximum 10 MB per live token, and add scheduled
  bucket-vs-database reconciliation. Rejected because it keeps a stateless
  token that can be stockpiled, requires new quota/schema semantics, and adds
  mandatory scheduled infrastructure.
- Proxy uploads through a Route Handler. Rejected because Vercel's 4.5 MB body
  limit blocks the 10 MB product limit and ADR-0008/D2 already ruled it out.
- **Chosen:** standard browser-to-Storage uploads authenticated with the
  caller's Supabase session JWT, with a narrow `storage.objects` INSERT policy
  that re-checks the reservation at upload time.

## Decision

Keep uploads direct from the browser to private Supabase Storage (never
through a Vercel Route Handler), but remove signed upload URLs from the client
and server:

1. A Server Action creates the pending `message_attachments` reservation
   (normal quota reservation trigger) and returns only `{ bucket, path }`.
   There is no `createSignedUploadUrl` minting step.
2. The browser sends the file with its own Supabase session JWT to the standard
   Storage upload endpoint (`POST /storage/v1/object/attachments/{path}`) as
   multipart `FormData` (`cacheControl=3600`, empty-name file field) with
   `apikey`, `Authorization: Bearer`, and `x-upsert: false`. XHR progress is
   unchanged; the upload never passes through the Next.js server.
3. A single narrow `storage.objects` INSERT policy for `authenticated` calls
   `private.can_upload_attachment(p_object_name, p_size, p_mimetype)`: a
   `SECURITY DEFINER`, `STABLE`, `search_path = ''` helper with no user-id
   argument that resolves the caller internally and requires a matching fresh
   `pending` reservation row for the exact path owned by that caller in an
   active membership. When Storage supplies the stored `metadata->>'size'` or
   `metadata->>'mimetype'` at upload check time, the helper also enforces
   `size <= reserved size` and matching normalized MIME. Deleting or rejecting
   the reservation makes the next upload attempt fail.
4. The bucket's 10 MB `file_size_limit` and exact allowed-MIME list remain the
   hard ceiling. There is no `UPDATE` or `DELETE` policy on `storage.objects`;
   `upsert: false` and the absence of UPDATE prevent overwriting, and users
   cannot remove objects the server has not released.
5. Existing post-upload server validation is unchanged: `HEAD` plus ranged
   `GET`, magic-byte/UTF-8 checks, shrink-only quota reconciliation (never
   grow), and `pending → available` binding. Quota counts the real validated
   size.
6. A low-frequency daily cleanup job (`GET /api/cron/attachments`, scheduled
   `0 3 * * *` in `vercel.json`, authorized by `CRON_SECRET`) runs the existing
   reaper to expire/reclaim stale pending reservations and then removes
   storage objects whose path has no live reservation row via the
   `tcktr_app`-only `private.attachment_orphan_paths(text[])` helper and the
   server-only storage admin client. It is idempotent.

## Consequences

- Removing the stateless signed-upload token eliminates the token-replay/orphan
  exploit and the token-TTL physical-storage bypass without changing the
  direct-to-storage transport or adding a request-body proxy. The policy still
  runs against the caller's session JWT, and a status change to
  `expired`/`reclaimed` blocks a subsequent upload attempt.
- Local verification confirmed that the policy enforces both reserved-size
  and MIME metadata checks (`20` bytes rejected for a `10`-byte reservation
  with an RLS denial; mismatched MIME rejected), and that the bucket enforces
  the 10 MB cap (`10_485_761` bytes rejected). Hosted Storage metadata timing
  is assumed to match the local stack and remains an A2/hosted verification
  item, not proven proof.
- Signed-upload URL behavior recorded in `docs/spikes/C.md` remains historical
  P0 evidence for TQ-19; production no longer uses signed upload URLs.
- Daily Vercel Cron scheduling and `CRON_SECRET` are operational prerequisites
  (Hobby cron is daily and best-effort). Storage cleanup of failed/aborted
  standard uploads before completion is best-effort; the daily sweep is the
  safety net, so transient orphans can exist until the next run.
- Reversal back to signed upload URLs would reopen the orphan-object risk;
  changing the policy or transport again requires a superseding ADR.

## References

[ADR-0008](0008-attachment-lifecycle-and-upload.md), [ADR-0011](0011-quota-failure-direction.md), [SPEC §6.2, §6.5, §8.7, §12, §17, §21; PRD ATT-02, D-02; docs/spikes/C.md](../spikes/C.md)
