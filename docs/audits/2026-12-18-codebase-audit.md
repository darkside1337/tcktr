# Tcktr codebase audit — 2026-12-18

**What this repo does:** Tcktr is a multi-tenant customer-support ticketing web app built with Next.js 16, TypeScript, Supabase Postgres with row-level security (RLS), Drizzle and Supabase Auth/Storage/Realtime. Staff manage a ticket queue and threaded conversations; customers create and reply to requests; owners and admins manage members, invitations and an audit log.

**Load assumed:** many concurrent staff and customers across multiple organisations, background cron maintenance and Realtime notifications. Correctness, tenant isolation, account lifecycle, data loss, concurrency, scaling and missing high-risk tests matter most.

**Method:** ten read-only audit tracks, each independently re-checked against the implementation by the lead reviewer. Findings below are validated defects or risks. Static review only: no tests, builds, migrations or hosted services were run. Hosted Supabase and Vercel behaviour remains unverified.

**Summary:** 1 High, 11 Medium, 8 Low numbered findings. Fourteen smaller validated items are summarized at the end.

## High

### 1. Account deletion can end in an unrecoverable partial state and a deleted profile can become active again

- **Kind:** Defect / account lifecycle / privacy. **Confidence:** high.
- **Locations:** `features/account/mutations.ts:305-313`, `features/account/actions.ts:35-36, 290-305`, `features/account/queries.ts:52-64`, `app/account/delete/page.tsx:14-20`, `lib/auth/ensure-profile.ts:25-35`, `features/organizations/actions.ts:106-121`, `features/invitations/actions.ts:556-559`, `drizzle/migrations/20261211174445_security_objects/migration.sql:129-145, 148-197`, `drizzle/migrations/20261212150511_invitation_security/migration.sql:133-150`, `drizzle/migrations/20261218120000_account_lifecycle/migration.sql:223-233`.
- **Evidence:** `deleteOwnAccount` commits `private.delete_account()` (P-7) before calling the Auth Admin API. If `deleteAuthUser` fails, the action returns `DELETE_UNKNOWN_NOTICE`: "Nothing has changed. Your account, memberships and tickets are as they were." In fact P-7 has anonymised the profile, set memberships to `deleted_user`, unassigned tickets and revoked invitations. After a reload, `/account` and `/account/delete` both call `notFound()` because `getAccountOverviewForClaims` filters `is_deleted = false`, so the retry path is gone while the Auth user still exists. Separately, `ensure_profile` is `ON CONFLICT (id) DO NOTHING` and the membership-creating definers never check `is_deleted`; the surviving Auth identity can therefore invoke `createOrganizationAction` or accept an invitation to an organisation where it has no membership row and become an active member/owner under the anonymised profile.
- **Impact:** A transient Auth failure leaves a half-deleted account that the UI says is untouched, cannot be completed after navigation/reload, and can reacquire active memberships. If the user becomes an owner again, P-7's owner block makes deletion permanently impossible because ownership transfer does not exist.
- **Fix:** Add an explicit post-commit partial state and recoverable retry surface for an `is_deleted` profile whose Auth identity still exists, with copy that says deletion is incomplete. Also reject deleted profiles in `ensureProfile`, `create_organization` and `accept_invitation` (preferably in the database definers as well as the actions).

## Medium

### 2. "Saved reply" drafts are memory-only and disappear after the offered sign-in

- **Kind:** Defect / data loss. **Confidence:** high.
- **Locations:** `features/conversations/components/reply-composer-live.tsx:125-132, 219-251`, `features/conversations/components/reply-composer-saved.tsx:43-109`, `features/tickets/components/request-composer-live.tsx:127-131, 187-195, 214-221`, `app/auth/callback/route.ts:54`.
- **Evidence:** Drafts live only in React `useState`. On a `401`, the composer is replaced by the "Saved reply" card whose primary action is a client link to `/login?...&next=<ticket URL>`. The page unmounts, the callback returns to the ticket URL, and the fresh page mounts an empty composer. Nothing writes the draft to storage or the server. The UI says "This reply was saved when your session ended" and "Sign in to send your reply. You will come back to this ticket"; FLOWS/UI-REFERENCE also describe the draft as preserved.
- **Impact:** Staff or customers who follow the sign-in path lose a long drafted reply. The existing end-to-end test verifies the card but stops before sign-in, so it does not catch this.
- **Fix:** Persist the draft across the sign-in round trip (for example `sessionStorage` keyed by organisation, ticket and visibility, restored and cleared appropriately), or persist a server-side draft. If persistence is not intended, change the copy and contract so the card is explicitly a copy-me display rather than a saved draft.

### 3. Signed-in `/login` can redirect-loop with `/organisations` and hide the account-deleted notice

- **Kind:** Defect / auth. **Confidence:** high.
- **Locations:** `app/(auth)/login/page.tsx:18-22`, `app/organisations/page.tsx:49-52`, `lib/auth/server.ts:35-54, 64-73`, `features/account/actions.ts:296-304`.
- **Evidence:** `/login` calls `getVerifiedClaims()`, which uses `supabase.auth.getClaims()`. With the installed Supabase client and asymmetric key signing, an unexpired JWT is verified locally from the cached JWK without consulting the Auth server. `/organisations` calls `getVerifiedUser()` (`getUser()`), which does require the Auth server. When the JWT is still valid but the user was deleted or Auth returns null/unavailable, `/login` redirects to `/organisations`, which redirects back to `/login`. Account deletion explicitly treats sign-out as best-effort; a failed sign-out leaves the cookies in place, reproducing the loop immediately.
- **Impact:** The user sees `ERR_TOO_MANY_REDIRECTS`, never reaches the "Account deleted" notice, and cannot use the sign-in surface during an Auth outage until the token expires or cookies are cleared manually.
- **Fix:** Make `/login`'s signed-in redirect depend on the same verified user lookup as `/organisations` (and skip it when `reason=account-deleted`), or make `/organisations` clear/repair a stale session when claims exist but `getUser()` returns null.

### 4. Turning a removed customer into staff leaves their old tickets unassignable and can block membership suspension

- **Kind:** Defect / database invariant. **Confidence:** medium-high.
- **Locations:** `drizzle/migrations/20261217130000_ticket_org_update_grants/migration.sql:40-88`, `drizzle/migrations/20261212150511_invitation_security/migration.sql:133-150`, `drizzle/migrations/20261218120000_account_lifecycle/migration.sql:28-41`.
- **Evidence:** `private.enforce_ticket_membership_roles()` runs on every `UPDATE OF organization_id, customer_user_id, assignee_user_id` and unconditionally requires the ticket's existing `customer_user_id` to still have role `customer`. A removed membership can accept an invitation with a different role and is reactivated with that role. For example, an old customer is removed, re-invited as an agent and accepts. Their historical tickets still point to them as `customer_user_id`, so any assignment/unassignment update raises `23514`. If that user is assigned to one of those tickets, P-23's unassign-on-suspend/remove update also raises and rolls back the membership change.
- **Impact:** Old requests become unassignable and the member can be impossible to suspend/remove until an administrator restores them to the customer role through a remove/re-invite workaround that is itself blocked when they hold one of their old tickets.
- **Fix:** Validate only that an INSERT has a customer-role requester (or that `customer_user_id` changed to a new value), mirroring the assignee check. Keep the existing historical-customer invariant out of unrelated assignment updates.

### 5. Attachment maintenance scales with the whole bucket and scans all pending rows

- **Kind:** Risk / scale. **Confidence:** high on mechanism; medium on when limits are reached.
- **Locations:** `lib/storage/index.ts:27-33, 140-151, 201-227`, `features/attachments/maintenance.ts:48-84`, `features/attachments/mutations.ts:40-42, 244-249, 497-555`, `app/api/cron/attachments/route.ts:22-39`, `drizzle/migrations/20261217200000_reaper_cron_contention/migration.sql:27-35`, `drizzle/migrations/20261211174438_init/migration.sql:152-153`.
- **Evidence:** `listStoredObjects` pages every object into one in-memory array, and `runAttachmentCleanup` duplicates it and deletes orphan objects sequentially. `deleteStoredObject` constructs a new Supabase admin client for every delete. The cron route has no `maxDuration`, and the reaper can perform up to 500 sequential Storage deletes before listing begins. Separately, `expire_pending_attachments` selects stale pending rows ordered by `(created_at, id)` but only a single-column index on `status` exists, so each upload-intent reap fetches and sorts every pending row.
- **Impact:** Large buckets can exhaust function memory/time, return 500 and accumulate orphan backlog; each uncontended upload intent also pays the inline reaper's scan/sort and lock contention.
- **Fix:** Stream the Storage listing page by page and persist a resumable cursor/deadline; cap work per invocation and reuse one admin client. Add `CREATE INDEX ... ON message_attachments (created_at, id) WHERE status = 'pending'` for stale expiry.

### 6. Mark-all notifications causes one full refresh per updated row and can show a no-op action from another organisation's unread count

- **Kind:** Defect / scale / UX. **Confidence:** high.
- **Locations:** `features/notifications/components/use-notifications.ts:93-96, 174-193, 205-216`, `features/notifications/actions.ts:35-45, 68-81`, `features/notifications/components/notification-panel.tsx:65-66`, `features/notifications/mutations.ts:56-74`, `app/o/[orgSlug]/layout.tsx:40-44`.
- **Evidence:** The Realtime callback calls `refresh()` on every `postgres_changes` event with no coalescing. Each refresh starts two server actions; both call `requireUser()` (`supabase.auth.getUser()`) before a query that calls `getVerifiedClaims()` again. Mark-all updates every unread notification row in one SQL statement, which emits one Realtime UPDATE per row, producing two server-action invocations per updated row plus the action's own refresh/revalidation. Also, panel visibility is driven by user-global `getUnreadCount()`, while `markAllNotificationsReadAction(organizationId)` only updates the current organisation: an unread alert from another organisation makes the button appear and remain after a zero-row click.
- **Impact:** Marking 200 alerts read can trigger roughly 400 server-action calls and hundreds of Auth/DB round trips, discarding all but the latest response. Users with only cross-organisation alerts get a permanent no-op "Mark all as read" control.
- **Fix:** Coalesce or single-flight/debounce event-driven refreshes, and/or return list plus count from one action. Drive the mark-all control from a current-organisation unread count (or disable/qualify it when the current organisation has none).

### 7. Dashboard and queue freshness probes re-run a full-organisation aggregate every 30 seconds per visible tab

- **Kind:** Risk / scale. **Confidence:** high on query shape.
- **Locations:** `features/dashboard/queries.ts:72-124, 202-225`, `features/dashboard/components/counts-freshness.tsx:53-94`, `features/dashboard/actions.ts:14-45`, `app/o/[orgSlug]/tickets/page.tsx:279-284`.
- **Evidence:** `readDashboardCounts` computes `count(*) FILTER` for every status and priority, `assigned_to_viewer`, `unassigned`, `sum(version)` and `max(updated_at)` over all tickets in the organisation. `CountsFreshness` calls that action on focus/visibility changes and every 30 seconds for every visible dashboard or queue tab, and the queue page runs the same revision query on load; there is no result cache. Indexes do not cover this mix of aggregates, so growing ticket history must be scanned repeatedly.
- **Impact:** An organisation with large history and many open staff tabs pays repeated full-org aggregates continuously; serverless compute/Auth/DB cost grows linearly with open tabs and history.
- **Fix:** Maintain an organisation-level ticket-change revision updated by ticket writes, or cache the revision for a short TTL shared across requests, and only run the full aggregate when the token changes or on actual page render.

### 8. The deferred ticket audit trigger scans the whole `audit_events` table on every status or priority change

- **Kind:** Defect / scale. **Confidence:** high.
- **Locations:** `drizzle/migrations/20261214214502_ticket_status_transitions/migration.sql:137-142, 188-193`, matching predicates at `:148-162, 199-213`; `drizzle/migrations/20261211174438_init/migration.sql:145-147`.
- **Evidence:** The "total" queries in `private.enforce_ticket_change_audit` filter only by `xmin`, `ticket_id` and `event_type`. Every existing `audit_events` index starts with `organization_id`. The two "match" queries include `organization_id = old.organization_id` and can use `(organization_id, ticket_id)`, but the total queries cannot.
- **Impact:** Every ticket status or priority update performs an unindexed scan of the append-only audit table while the ticket row is locked. As history grows, all status/priority changes and reopens get steadily slower.
- **Fix:** Add `and a.organization_id = old.organization_id` to both total-count queries so all four predicates use the existing `(organization_id, ticket_id)` index.

### 9. Dialogs clip their content and controls on short viewports, mobile keyboards and large text

- **Kind:** Defect / accessibility. **Confidence:** high.
- **Locations:** `components/ui/dialog.tsx:55-66`, `components/ui/alert-dialog.tsx:53-65`, `features/organizations/components/create-organization-dialog.tsx:80-140`.
- **Evidence:** Both popup classes centre with `fixed top-1/2 ... -translate-y-1/2` and set no `max-height` or overflow container. The create-organisation dialog contains a header, description, two fields with hints/errors and footer, and autofocuses the first input. Base UI locks body scroll while modal. On a short phone with the keyboard open (especially Android), short landscape viewport or 200% text, the dialog exceeds the viewport and the top/bottom controls become unreachable. The alert dialog also lacks a viewport gutter for `max-w-xs` at 320px.
- **Impact:** Users cannot reach the Create button or first field without changing orientation/zoom or closing the dialog.
- **Fix:** Add `max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain` and horizontal viewport gutters to the dialog/alert-dialog content.

### 10. Audit-log target labels keep a deleted member's pre-deletion name

- **Kind:** Defect / privacy. **Confidence:** high.
- **Locations:** `features/audit/queries.ts:324-337`, `features/audit/domain.ts:237-255`, `features/account/components/delete-account-view.tsx:58-59`, `drizzle/migrations/20261218120000_account_lifecycle/migration.sql:223-228`.
- **Evidence:** Actor names are resolved from the current `profiles` row and anonymised by `resolvedProfileName`. Target labels instead read `payload.displayName` snapshots. Account deletion changes the profile name to "Deleted User", but historical membership audit rows keep the original payload and the P-17 log renders that name as the target.
- **Impact:** After an account is deleted, admins still see the person's original name as the target of earlier membership events, contradicting the deletion promise that audit history stays with the name shown as "Deleted User".
- **Fix:** For membership targets, resolve `entity_id → memberships.user_id → profiles` and apply the same anonymisation rule, falling back to the payload snapshot only when no profile can be resolved.

### 11. Invitation-link CopyField zooms on iOS and keeps a stale "Link copied" state across new links

- **Kind:** Defect / mobile UX. **Confidence:** high.
- **Locations:** `components/shared/copy-field.tsx:31, 58-64, 75-81`, `features/invitations/components/invitations-panel.tsx:141-146, 235-261`, `components/ui/input.tsx:11`.
- **Evidence:** `CopyField` overrides the shared 16px input with `text-[13px]` and selects on focus; iOS Safari/Chrome zooms the page when focusing an input below 16px. Its `copied` state is set once and never reset when `value` changes. Resending or creating another invitation updates the same mounted `InvitationLinkCard` with a new `issued.link`, so the input shows link B while the status still says "Link copied."
- **Impact:** Mobile admins zoom the page when tapping the link. Worse, an admin may believe the new link was copied when the clipboard still contains the previous (now revoked) link.
- **Fix:** Keep `text-base` (16px) on the input, reset copy status when `value` changes, and clear the status after a short timeout.

### 12. Oversized numeric search terms or ticket URLs fail the whole queue/detail instead of returning no match or 404

- **Kind:** Defect / input handling. **Confidence:** high on behavior; exact SQLSTATE depends on Postgres inference.
- **Locations:** `features/tickets/queries.ts:67-76, 194-202`, `features/tickets/schemas.ts:24-31`, `app/o/[orgSlug]/tickets/[ticketNumber]/page.tsx:49-53`.
- **Evidence:** Both paths compare a JavaScript number to the Postgres `integer` column `tickets.number`. Search accepts up to 200 digits and `parseTicketNumber` accepts any safe positive integer. A query such as `q=3000000000` (a plausible 10-digit phone-like entry) or path `/tickets/3000000000` exceeds `int4`; Postgres rejects the comparison (`22003`/`22P02`). The queue renders "The queue could not be loaded" and the detail page renders its retryable failure state instead of normal no-match/`notFound()`.
- **Impact:** Ordinary user input breaks search and ticket navigation until the query is cleared or edited.
- **Fix:** Only add the numeric-number predicate when the parsed value is within `1..2147483647` (still applying the subject search), and reject larger ticket numbers in `parseTicketNumber` so they resolve to not-found.

## Low

### 13. Reply and internal-note panels share one idempotency key, so a lost response can make one panel report the other's success

- **Kind:** Defect / idempotency. **Confidence:** high.
- **Locations:** `features/conversations/components/reply-composer-live.tsx:129, 164-178, 236-242`, `features/conversations/mutations.ts:147-175, 217-225`, `drizzle/schema.ts:251-253`.
- **Evidence:** One `idempotencyKey` is used for both visibility tabs, and `findReplay` matches on organisation, ticket, author and key without checking or requiring the requested visibility. If a public reply commits but its response is lost, the key is not rotated. The user switches to Internal note and sends: the server replays the earlier public message with `visibility: "public"`, the client announces "Reply sent" and clears the public panel. The internal note was never written.
- **Impact:** A note can be silently dropped while the UI reports success; the reverse case can report "Internal note added" for a public reply.
- **Fix:** Use separate idempotency keys per visibility and/or reject a replay whose stored visibility differs from the submitted visibility.

### 14. Removing an attachment races binding and can leave a live message pointing at a deleted object

- **Kind:** Defect / race. **Confidence:** high.
- **Locations:** `features/attachments/mutations.ts:461-495, 558-620`, `drizzle/migrations/20261217180000_attachment_reaper_claims/migration.sql:176-232`.
- **Evidence:** `removeAttachmentUpload` deletes the Storage object before running `expireAndReclaim`. A concurrent send can bind the still-`pending` row (`status='available'`) in that window. The subsequent removal update only matches `status='pending'`, so it affects nothing but still reports success.
- **Impact:** A sent message references an attachment that 404s on download, while quota remains reserved for the nonexistent object. Already recorded as a deferred residual, but it is a real race.
- **Fix:** Lock the row and transition it out of bindable state before deleting the object, or change the final transition to detect a concurrent bind and report a conflict.

### 15. The inline reaper expires attachment IDs carried by a long-lived draft, making the next upload/send retry fail repeatedly

- **Kind:** Defect / UX. **Confidence:** high.
- **Locations:** `features/attachments/mutations.ts:244-249, 263-298`, `features/attachments/components/use-attachment-uploads.ts:528-568`, `features/attachments/components/attachment-state.ts:134-150`.
- **Evidence:** A new upload intent first reaps stale pending rows, then validates all existing attachment IDs still have `status='pending'`. A draft left open beyond 24 hours still keeps previously uploaded rows in `serverAttachmentIds`; the reaper expires those rows at the start of the very next intent, then validation rejects the draft. Retry only cleans the newly failed row and resends the same stale IDs.
- **Impact:** After 24 hours, drafts fail repeatedly with "Attachment is not available for this draft" until the user manually removes all stale rows and re-uploads.
- **Fix:** Validate/filter existing IDs before reaping, return dropped expired IDs to the client and prune those rows, or remove only stale rows from the intent instead of failing the whole request.

### 16. Concurrent avatar uploads/removals permanently orphan storage objects

- **Kind:** Defect / storage leak. **Confidence:** high.
- **Locations:** `features/account/mutations.ts:80-102, 174-245`, `lib/storage/index.ts:153-198`.
- **Evidence:** `profileStateForUpdate` takes no `FOR UPDATE` lock despite its name. Two uploads both read old path A, upload B1 and B2, both update the profile, and both delete A; B1 is never referenced or deleted. An upload racing a removal has the same result. There is no avatar orphan reaper and no rate limit on the action.
- **Impact:** Authenticated users can accumulate unreferenced private objects with parallel uploads, consuming Storage indefinitely.
- **Fix:** Lock the profile row (`FOR UPDATE`) or use a single atomic update-returning statement to capture the previous path, and consider an avatar orphan sweep.

### 17. The Drizzle snapshot chain is stale, so the next `db:generate` will re-emit already-applied DDL

- **Kind:** Defect / migration workflow. **Confidence:** high.
- **Locations:** `drizzle/migrations/` (8 of 24 migration folders have `snapshot.json`; the leaf is `20261215170538_attachment_lifecycle`, leaving 16 later folders without a snapshot), `drizzle/schema.ts:254-307, 390-448`, `drizzle.config.ts`.
- **Evidence:** Drizzle Kit reconstructs schema state from the leaf snapshot. The leaf snapshot predates the reaper columns/index, audit integrity checks, keyset index, unread index and account lifecycle changes already present in `schema.ts`.
- **Impact:** The documented `pnpm db:generate` path produces a migration that re-adds existing columns/constraints/indexes and fails on apply until snapshots are manually repaired.
- **Fix:** Backfill/regenerate the missing snapshots from a clean migrated database and add a check that the leaf snapshot matches the applied schema.

### 18. Expired invitations permanently lock the invited email's role

- **Kind:** Defect / workflow. **Confidence:** high.
- **Locations:** `features/invitations/mutations.ts:248-259, 315-335`, `features/invitations/components/invitation-row.tsx:37-107`, `drizzle/migrations/20261211174438_init/migration.sql:148`.
- **Evidence:** The duplicate-pending check and unique index treat expired invitations as still pending (`accepted_at IS NULL AND revoked_at IS NULL`). Resending preserves the old role, and an expired row offers Resend but not Revoke. Creating a new invitation for another role is refused.
- **Impact:** If a customer invitation expires and the admin now wants that address as an agent, there is no path to change it without having the invitee accept the wrong role (or a database repair).
- **Fix:** Allow a new invitation to supersede/revoke an expired one, or offer Revoke on expired rows and permit regeneration with a new role.

### 19. Audit-log navigation loses context and offset pagination repeats rows when new events arrive

- **Kind:** Defect / UI and pagination. **Confidence:** high on code path.
- **Locations:** `features/audit/queries.ts:272-295`, `features/audit/components/audit-log-record.tsx:40-57`, `app/o/[orgSlug]/audit/loading.tsx:1-6`, `features/audit/components/audit-log-states.tsx:17-41`, `app/o/[orgSlug]/audit/page.tsx:82-105`.
- **Evidence:** Count and page rows are separate READ COMMITTED queries, and pagination uses offset over newest-first append-only data. A new event inserted between page 1 and page 2 shifts offsets, repeating the last row of page 1 and pushing later rows off the page. In addition, the route-level `loading.tsx` replaces the entire page including header, filters and pager while `AuditLogLoading` only draws skeleton rows.
- **Impact:** Admins can see duplicate/skipped audit rows under concurrent activity and lose their filter context during navigation even though the component comment says the header stays outside loading.
- **Fix:** Use keyset pagination over `(created_at, id)` (or pin a snapshot boundary), and move the Suspense/loading boundary around `AuditLogRecord` so header and toolbar persist.

### 20. Test harness and CI coverage have several safety and gate gaps

- **Kind:** Defect / test infrastructure and missing tests. **Confidence:** high.
- **Locations:** `tests/global-teardown.ts:12-85`, `tests/support/run.ts:29, 126-132, 164-168`, `tests/auth.setup.ts:18-21`, `playwright.config.ts:34-46`, `.github/workflows/ci.yml:100-165`, `playwright.prod.config.ts:25-51`, `package.json:25`, `vitest.config.mts:48-77`.
- **Evidence:** Global teardown reads and deletes rows/users for every `.test-runs/*.json` file in the checkout, so a concurrent Playwright invocation's fixtures can be torn down mid-run. The local-stack guard compares `new URL(value).hostname` with `"::1"` (WHATWG gives `"[::1]"`) and does not reject pg `?host=`/`?hostaddr=` overrides, unlike `lib/db/local-url.ts`. The production smoke suite only runs under `test:e2e:prod`, which CI never invokes. The Vitest integration project excludes `app/**/*.integration.test.*` and `.tsx` integration files that the unit project explicitly excludes, so such tests could run nowhere.
- **Impact:** Parallel e2e runs can destroy each other's data; valid IPv6 loopback configs fail while query overrides bypass the guard; production-build public-surface regressions and app-layer integration tests can be missed silently.
- **Fix:** Give each Playwright process its own marker directory and tear down only that run; reuse `assertLocalValue` from `lib/db/local-url.ts`; add `test:e2e:prod` to CI or document it as manual-only; align Vitest include/exclude patterns for all app/feature/lib `.ts`/`.tsx` integration tests; add a guard test for the patterns.

## Additional smaller validated items

Fourteen smaller validated items/groups were left out of the numbered list to keep the findings actionable:

1. **Defect:** A freshly signed-in user with no profile gets a 404 at `/account` and `/account/delete`; profiles are only created during organisation creation or invitation acceptance (`lib/auth/ensure-profile.ts`, `app/account/page.tsx:20-26`).
2. **Missing test:** The `/auth/callback` success path (honouring `next`, default destination, consuming and deleting `tcktr_invite_return`) is untested; existing tests cover only error branches (`features/auth/tests/callback-route.test.ts`).
3. **Hardening:** `/api/test/session` is gated only by `E2E_TEST_AUTH=1` and non-production, while `.env.example` opts developers in. Require a loopback Supabase URL in the route and default the flag off (`app/api/test/session/route.ts:24-31`, `.env.example:26-27`).
4. **Suggestion / policy call:** Rate-limit slots are consumed inside the same transaction as the write, so late validation/binding failures roll the slot back. Decide whether failed attempts should count and test that policy (`lib/rate-limit/index.ts:32-45`, `features/tickets/mutations.ts:412`, `features/conversations/mutations.ts:238`).
5. **Speed:** Organisation pages resolve the same tenant membership twice because the layout uses the cached `resolveOrganization` while `requireOrganizationPage` calls the uncached `resolveOrganizationForClaims` (`app/o/[orgSlug]/layout.tsx:40-44`, `app/o/[orgSlug]/require-organization-page.ts:50`, `lib/tenant/resolve-organization.ts:84-124`).
6. **Defect:** The queue assignee select cannot represent a suspended/former assignee UUID that is valid in the URL; changing another filter silently drops that assignee (`features/tickets/components/queue-toolbar.tsx:57-68, 152-159`).
7. **Defect / pagination edge:** Invitations render the full unbounded history, and a members page number past the end shows "No members match" with no pager or clear action (`features/invitations/queries.ts:82-124`, `app/o/[orgSlug]/members/page.tsx:174-186`, `features/members/queries.ts:99-137`).
8. **Defect:** A stale "Profile saved" success notice can render next to a newer display-name error because success is derived from either action's state (`features/account/components/profile-section.tsx:86-87, 107-159`).
9. **Accessibility defect:** A repeated notification title does not re-announce because the live-region string is unchanged, and the stale-counts warning inserts its `role="status"` region only when it becomes visible rather than reusing a persistent region (`features/notifications/components/use-notifications.ts:104-122`, `features/dashboard/components/counts-freshness.tsx:134-147`, `features/dashboard/components/stale-counts-notice.tsx:20-42`).
10. **Accessibility/metadata defect:** `CustomerHeader` hard-codes `aria-current="page"` for "My requests" on ticket detail and new-request routes, and the client P-21 title recomputes from the pathname alone, diverging from the server's claims/role-aware title (`components/shared/customer-header.tsx:71-77`, `app/not-found.tsx:36-56`, `app/p21-title.tsx:10-18`).
11. **Design-system/primitive defects:** The unused Button/Badge `link` variants have 2.55:1 dark text contrast; design-system `ThemeToggle` turns off a stored light reading on mount and leaves `color-scheme` stale; `Tabs`/`ToggleGroup` accept `orientation` but do not forward it to Base UI; the typography specimen renders 36px display instead of the documented 34px (`components/ui/button.tsx:23`, `components/ui/badge.tsx:24`, `app/design-system/_components/theme-toggle.tsx:20-27`, `components/ui/tabs.tsx:7-22`, `components/ui/toggle-group.tsx:23-54`, `app/design-system/_components/page/typography.tsx:7-11`).
12. **Brand asset defects:** The downloadable wordmark/monochrome SVG viewBoxes include large dead space compared with the React lockups, and no favicon/icon asset exists despite `/favicon.ico` being whitelisted (`public/brand/tcktr/tcktr-wordmark.svg`, `public/brand/tcktr/tcktr-monochrome.svg`, `components/shared/tcktr-logo.tsx:16-24`, `public/`).
13. **Missing tests/docs:** `CountsFreshness`, `visibleThreadEntries`, and notification hook decision logic lack direct tests; `tests/README.md` has stale worker/marker/fixture claims and `docs/TEST-PERF.md` cites a missing `docs/test-perf/baseline-e2e-junit.xml` (`features/dashboard/components/counts-freshness.tsx`, `features/audit/components/thread-timeline.ts`, `features/notifications/components/use-notifications.ts`, `tests/README.md`, `docs/TEST-PERF.md:7-10`).
14. **Lean / defense-in-depth:** Redundant indexes exist on `messages (organization_id, ticket_id, created_at)` and `memberships (organization_id, id)`; `accountDeletionBlock`, `updateOrganizationTargetSchema` and the `hasAssignedTickets` branch have no production consumer; the audit insert policy still trusts `tcktr_app` to write standalone well-formed ticket/membership/invitation events with arbitrary payloads (`drizzle/migrations/20261217190000_thread_messages_keyset_index/migration.sql:3-4`, `drizzle/migrations/20261211174438_init/migration.sql:43, 155`, `features/account/domain.ts:9-19`, `features/organizations/schemas.ts:77-83`, `features/invitations/domain/invitation.ts:125-145`).

## Not checked

- No tests, builds, lint, typecheck, database queries or migrations were executed; the audit was static and read-only apart from writing this report.
- Hosted Supabase Auth/Storage/Realtime/pooler behaviour and Vercel runtime limits remain unverified.
- Notification fan-out SQL and full RLS policy matrices were reviewed structurally by the database audit; the ~2,950-line policy-helper-rewrite integration test was not read line by line.
- E2E specs were inspected for structure and specific failures but not executed; dynamic browser/assistive-technology behaviour (screen readers, iOS zoom, keyboard behaviour) was reasoned from source and standards rather than observed.

**Verdict:** Fix the account-deletion lifecycle state first, then the saved-reply loss, redirect loop, ticket customer-role invariant and the scaling hot paths.
