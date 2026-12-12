# Spike B — SSR sessions, Google sign-in and AUTH-07

**B1 verdict:** PASS (hosted)
**B2 verdict:** PASS (local only)
**Run:** 2026-12-12
**Project:** B1 hosted `mxkjvdiukaibfgsustwy`; B2 the local Supabase stack, no hosted database or invitation run
**Endpoint:** B1 hosted Auth `/auth/v1` with the application at `http://localhost:3000`; B2 local API `127.0.0.1:54321` and database `127.0.0.1:54322`

## Question

B1: does the Supabase SSR session lifecycle survive the Next.js proxy and `/auth/callback`, does a real hosted Google sign-in complete the PKCE exchange, what claims shape does it produce, does an authenticated response carry the intended no-store policy, and can the hosted migration role read `auth.users.email_confirmed_at`?

B2: does `AUTH-07` hold on `/invite/[token]` through P-3 — a confirmed matching address accepts, a verified mismatch is rejected, an unconfirmed local identity is rejected, and an accepted invitation records the membership and audit event?

## B1 — Hosted session and Google sign-in

### Setup

The hosted project already has Google as its only provider; `auth/v1/settings` reported `external.google = true`. The application was running at `http://localhost:3000` against the hosted Auth endpoint. A full sign-in was observed in the owner's browser without altering the owner's Google session: the existing Google session was reused through the account chooser.

### Result

| Observation        | Observed                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Provider           | `auth/v1/settings` returned `external.google = true`                                                                         |
| Authorize redirect | `/login` → hosted `/auth/v1/authorize` `302` with `redirect_to=http://localhost:3000/auth/callback`                          |
| Account chooser    | Google account chooser completed; the owner's Google session was not modified                                                |
| Hosted callback    | hosted `/auth/v1/callback` `302` → `http://localhost:3000/auth/callback?code=...`                                            |
| Local callback     | local `/auth/callback` `307` → `/organisations` `200`                                                                        |
| PKCE exchange      | chunked `sb-...-auth-token.0`/`.1` `Set-Cookie`; the code verifier cookie was cleared, so the server-side exchange succeeded |

### Claims shape

| Property                       | Observed                                                               |
| ------------------------------ | ---------------------------------------------------------------------- |
| `alg` / `kid`                  | `ES256` with a `kid` (asymmetric)                                      |
| `aud`                          | `authenticated`                                                        |
| `email`                        | top-level                                                              |
| `app_metadata.provider`        | `google`                                                               |
| top-level `email_verified`     | absent                                                                 |
| `user_metadata.email_verified` | `true` — the forbidden source is present but is never read for AUTH-07 |

### Hosted migration-role probe

The hosted migration role `postgres` executed `select email_confirmed_at from auth.users limit 0`. It succeeded and read zero rows; no user rows were read, returned or logged. The hosted P-3 path is therefore not blocked by a missing column privilege. This is a privilege probe only: the automated acceptance proof is local B2, and no hosted acceptance was run.

### Cache headers

| Response                       | Observed                                                                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/auth/callback`               | `cache-control: private, no-cache, no-store, must-revalidate, max-age=0`, `pragma: no-cache`, `expires: 0`; chunked auth-token cookies; verifier cleared |
| Authenticated `/organisations` | `Cache-Control: no-store`                                                                                                                                |
| `proxy.ts`                     | `getClaims()` refresh; `copyCacheHeaders` on rewritten cookie responses; `applyNoStoreHeaders` always                                                    |

## B2 — AUTH-07 on `/invite/[token]`

### Setup

B2 ran against the local Supabase stack and the local database only. The P-3 enforcement was exercised through `withUserTransaction` in [acceptance.integration.test.ts](../../features/invitations/tests/acceptance.integration.test.ts) and through the application operation in [mutations.integration.test.ts](../../features/invitations/tests/mutations.integration.test.ts); the route and journeys were exercised in [invite-accept.spec.ts](../../tests/e2e/invite-accept.spec.ts), [customer.spec.ts](../../tests/e2e/customer.spec.ts), [queue.spec.ts](../../tests/e2e/queue.spec.ts) and [journey.spec.ts](../../tests/e2e/journey.spec.ts). Local identities were created with confirmations on for the integration seam and with the existing confirmed test identities for the browser journeys.

### Result

| Case                                      | Result                                                                                                  | Evidence                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Confirmed matching address                | Accepts: one active membership, invitation marked accepted, one `invitation.accepted` event             | acceptance/mutations integration; invite-accept happy journey |
| Verified address that does not match      | Rejected by P-3; no membership and no acceptance event                                                  | acceptance/mutations integration                              |
| Unconfirmed local identity                | Rejected at the P-3 feature-operation seam                                                              | acceptance/mutations `rejects an unconfirmed address`         |
| Accepted invitation by a verified address | One active membership and exactly one `invitation.accepted` audit event, in the same transaction        | acceptance integration; invite-accept happy journey           |
| Two-context journeys                      | Customer accepts and lands on P-09 with its confirmation; staff invitee lands on P-08 with its own copy | invite-accept, customer, queue and journey specs              |

The **page-level unconfirmed P-06 case is not covered by a browser test.** The local stack runs with email confirmations off, so it cannot mint an unconfirmed session; changing committed auth config to force one is out of scope (Round 2 condition). The definer and feature-operation rejection is the enforcement proof; the page's unconfirmed state remains a designed copy state without a browser case.

## What is local and what is hosted

- **Hosted (B1 only):** Google provider, `/auth/v1/authorize` and `/auth/v1/callback`, the local `/auth/callback` PKCE exchange, the claims shape, the no-store headers, and the read-only `auth.users.email_confirmed_at` probe.
- **Local (B2 only):** the P-3 preview and acceptance definers, the invitation route, the membership matrix and the audit event, and every browser journey. The local stack uses email/password identities; Google is hosted only.
- **Not claimed:** a hosted AUTH-07 or invitation-acceptance run. B1 proves the Auth/session half, not hosted database schema or invitation behaviour. Spike A2 (hosted pooler behaviour and Data API closure) and Spike C (Storage, quota and Realtime) remain unrun and unclaimed.

## Caveats

- B1 observed the application's Auth/session path while the post-callback page used the local database, per the S-02 plan. It makes no hosted schema claim.
- The hosted probe read zero rows and logged no user data; it does not replace the local acceptance evidence.
- The unconfirmed browser case stays unrun for the stated environment reason. It must not be simulated by changing committed auth configuration.
- Google identities are always confirmed, so a real Google user cannot construct the unconfirmed case; that is why the local stack is the only path for it.

## References

[SPEC §5](../SPEC.md#5-identity-sessions-and-authentication), [§20](../SPEC.md#20-technical-spikes-and-release-gates), [ADR-0014](../adr/0014-google-only-sign-in.md), [ADR-0018](../adr/0018-invitation-preview-and-acceptance.md), [S-02 plan §D P0/P5](../plans/S-02.md), [SEAMS](../SEAMS.md).
