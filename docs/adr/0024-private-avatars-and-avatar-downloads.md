---
id: ADR-0024
title: Private avatars bucket and server-mediated avatar download
status: Accepted
date: 2026-12-17
deciders: project owner
supersedes: none
affects:
  [
    SPEC §5,
    SPEC §6.5,
    SPEC §8.1,
    SPEC §12,
    SPEC §15,
    SPEC §17,
    SPEC §18,
    SPEC §19,
  ]
---

## Context

P-19 lets a person upload or remove a profile photo (`AUTH-05`). Attachments
(ADR-0021) solve a different problem: 10 MB files with an organisation quota
and a browser-to-Storage upload transport. Avatars are small (2 MB), personal
to a profile, have no organisation quota, and must follow profile visibility
under RLS. The product also needs a stable URL for rendering an avatar without
exposing a storage path or bytes directly.

## Options considered

- **`storage.objects` policies for authenticated browser upload/read.**
  Rejected: it widens the Storage Data API surface, needs another
  `SECURITY DEFINER` helper to re-evaluate profile visibility, and makes a
  small personal file depend on direct Storage authorization. A private bucket
  with server-only helpers has no browser storage path.
- **Signed upload URLs.** Rejected: ADR-0021 rejected reusable signed-upload
  tokens for attachments because of replay/orphan risk; a 2 MB avatar fits the
  Server Action body limit, so a direct server-side upload is simpler and does
  not mint a reusable upload token.
- **A public bucket or public URLs.** Rejected: avatars are personal data.
  Public URLs bypass RLS/profile visibility and remain byte-accessible after
  membership loss or deletion.
- **Relying on the browser-supplied MIME type.** Rejected: MIME headers are
  caller-controlled. Size, declared type and actual magic bytes must be
  validated server-side before upload.

## Decision

1. **Private bucket.** The S-11 migration creates one private bucket `avatars`
   (`public = false`, `file_size_limit = 2097152`, `allowed_mime_types =
{image/png, image/jpeg, image/webp}`). The §18 gate asserts the exact bucket
   row and both `storage.buckets` rows in its snapshot. **No `storage.objects`
   policy is added for `avatars`**; the existing attachment policies stay
   byte-for-byte unchanged. The browser holds no direct path to avatar objects.
2. **Server-only storage helpers.** `lib/storage` adds
   `uploadAvatarObject`, `removeAvatarObject` and `createAvatarSignedUrl`
   using the secret-key admin client. The secret key remains confined to
   server-only `lib/storage` and `lib/auth/admin`; neither queries domain tables
   and neither is imported by client code.
3. **Upload and removal.** The Server Action receives at most 2 MB (Next
   `experimental.serverActions.bodySizeLimit: "3mb"`), validates size, MIME type
   (`image/png`, `image/jpeg`, `image/webp`) and magic bytes in memory, uploads
   to a server-generated path `${userId}/${randomUUID()}`, then updates
   `profiles.avatar_path` through `lib/db` for the caller's non-deleted
   profile. If the database update fails, the newly uploaded object is deleted;
   deletion of the previous object is best-effort after commit. Removal clears
   `avatar_path` first and deletes the old object best-effort. Account deletion
   deletes `previous_avatar_path` best-effort after P-7 commits.
4. **Download route.** `GET /api/avatars/[userId]` validates the UUID param and
   verified claims before any lookup, resolves `getVisibleAvatarPathForClaims`
   under RLS, and redirects to a **60 s** signed URL with
   `Cache-Control: private, no-store`. Unauthenticated, invalid, invisible or
   no-avatar requests return a blank **404** with `no-store` (anti-oracle). The
   route never streams bytes itself.
5. **Profile update guard.** Profile updates (display name and avatar path)
   require a non-deleted profile at both the operation and `profiles_update`
   policy (`is_deleted = false` in `USING` and `WITH CHECK`).

## Consequences

- `next.config.ts` carries `experimental.serverActions.bodySizeLimit: "3mb"`
  for the avatar form; attachments keep their direct-to-Storage transport.
- Downloads are short-lived signed redirects, not stable public links; the
  `no-store` header prevents caching, and every request re-checks visibility
  under RLS. A removed or deleted membership or a deleted profile no longer
  resolves the avatar.
- Object cleanup is best-effort: a failed old-object delete, failed new-object
  cleanup after a network error, or an account deletion object delete can leave
  an orphan object in the private bucket; it is unreachable without a signed
  URL and is not counted in the organisation quota. Local integration tests
  cover the helper and route; hosted Storage behaviour for the `avatars` bucket
  remains unclaimed (A2/hosted verification), and the attachments hosted proof
  stays separately unclaimed.
- The bucket row, helper inventory and existing storage policy inventory are
  pinned in the §18 gate; adding a storage policy or changing the bucket
  requires a gate change and a superseding ADR.
- Reversing the private bucket, server upload or signed-download design
  requires a superseding ADR.

## References

[ADR-0007](0007-privileged-operations-and-audit.md),
[ADR-0016](0016-reading-preference.md),
[ADR-0020](0020-table-wide-grants-for-shared-app-role.md),
[ADR-0021](0021-authenticated-direct-attachment-upload.md),
[ADR-0023](0023-account-lifecycle-and-unassignment.md),
[SPEC §5, §6.5, §8.1, §12, §15, §17, §18, §19](../SPEC.md); PRD AUTH-05,
OD-07, OD-10; FLOWS P-19; UI-REFERENCE P-19; [S-11 plan](../plans/S-11.md)
