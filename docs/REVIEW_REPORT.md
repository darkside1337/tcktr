# Tcktr — Independent Engineering Review Report

| Field                | Value                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| Project              | **Tcktr** (multi-tenant helpdesk SaaS)                                                               |
| Documents reviewed   | `PRD.md` v1.0 and `SPEC.md` v1.0 (as uploaded)                                                       |
| Deliverables         | This report, revised `PRD.md` v1.1, revised `SPEC.md` v1.1                                           |
| Review date          | 2026-12-07                                                                                           |
| Reference convention | "PRD §x" / "SPEC §y" refer to the **original v1.0** section numbers unless a "v1.1" prefix is given. |

---

## 1. Overall assessment

**Tcktr is a well-conceived, honestly scoped project with a strong security instinct, and it is not yet ready for feature implementation.**

What is genuinely good: the PRD is bounded (the non-goals list does real work), roles are organization-scoped rather than global, and the SPEC is candid about what is unproven: it names Spike A as a release-blocking gate instead of pretending the Drizzle + RLS design works. The authors treat security failures as release blockers, which is the right posture for a multi-tenant product.

What is wrong is mostly **not** weak decisions but **gaps the documents do not know they have**. The open-questions lists (PRD §14, SPEC §21) are good, but they miss the items that matter most:

1. **The customer is a P0 actor with no defined way to enter the system** (F-01). The whole core flow depends on it.
2. **The documents never ask whether users can reach the database around Tcktr's server code** (F-02). With Supabase, they usually can, by default, through its auto-generated Data API. That would silently invalidate the workflow rules the SPEC puts in application code.
3. **The "internal notes are never visible to customers" rule is stated but is not achievable by the designs given for attachments, events and notifications** (F-03).
4. **The first P0 feature (organization creation) cannot be built under the stated "no RLS bypass" rule**, and nothing enumerates the controlled exceptions (F-04).
5. **Membership removal/suspension is a status change in the requirements but a row-and-FK concept in the schema**, and foreign keys cannot enforce what the SPEC says they enforce (F-05).

None of these is exotic; each is cheap to fix now and expensive to discover after the schema exists.

On realism: the scope is achievable for a portfolio project _if_ three pieces of optional-looking infrastructure are kept out of v1 (Realtime, an outbox, system-sent email), none of which any requirement actually needs. The hardest part is the Drizzle-on-RLS data path plus Storage, which is where the project's learning value (and risk) is concentrated; Spike A is correctly placed first.

**Verdict in one line:** not ready for feature implementation; ready to start Spikes A and B and to make a short list of product decisions. §9 gives the exact conditions.

## 2. How this review was done, and what is _not_ validated

- I read both documents in full, compared them requirement by requirement, and revised them.
- I checked specific technical assumptions against **current vendor documentation and other public sources** (Next.js, Supabase, Drizzle). Those checks are listed with sources in **Appendix A**. They show what the documentation says, and some sources are third-party (flagged).
- **I did not run any code, create any Supabase project, or test any policy.** No part of the architecture has been validated by execution. The revised SPEC reflects this with explicit tags (`[BASELINE]`, `[DOCUMENTED]`, `[PROPOSED]`, `[ASSUMPTION]`, `[OPEN]`). "Documented" never means "proven in Tcktr".
- Items I could not check are in **Appendix B**.

## 3. Decisions I would keep (and did)

Not every line needs changing. These are sound and were preserved:

- **Organization-scoped roles on the membership record; no global `profiles.role`** (SPEC §7.2). Correct, and it makes ORG-02/04 natural.
- **Deny by default, RLS as the boundary, application checks as necessary-but-insufficient** (SPEC §1, §7.3). The right model for the stated goals.
- **Gating on spikes and release blockers** (SPEC §20); the "do not weaken RLS to preserve ORM uniformity" rule (SPEC §6.4).
- **Invitations store `token_hash`, never the raw token** (SPEC §8.4); private buckets plus short-lived signed URLs, never public URLs (SPEC §8.7, §12).
- **Tenant-aware composite foreign keys** (SPEC §7.1), kept but scoped to where they protect against a real cross-tenant mix-up.
- **One domain-level transition policy** (PRD §8, SPEC §10); **no generic repository layer** (SPEC §4.3).
- **The non-goals list and the "do not label a metric SLA" caution** (PRD §4, §13).
- **Tests with at least two organizations and direct data-access attempts** (SPEC §15).
- **Drizzle itself.** It is a legitimate choice, and SPEC §6.4 correctly makes it conditional. I did not recommend replacing it (see F-02 for the one tradeoff worth recording).

## 4. Findings

Severity scale:

- **Critical:** must be resolved before schema design or before the first feature that depends on it. Not necessarily fatal, but the project would otherwise build on an undefined or unsafe foundation.
- **Major:** should be fixed in the documents before implementation; a wrong guess is costly.
- **Minor:** worth fixing, low risk if deferred.
- **Preference:** my taste; take it or leave it.

The tag _Changed in docs_ says what I did. **Open** means it needs your decision (see §6).

### Critical

#### F-01 — The customer–organization relationship is undefined, and P0 depends on it

_References:_ PRD §5.4, TKT-01, §12(3), §14 ("Customer-to-organization relationship"), ORG-05/06 (P1), §15; SPEC §7.2 ("Limited"), §8.3, §8.5, §21(3).

The PRD acknowledges this as a risk but treats it as something to "define", yet it determines the shape of everything else:

- TKT-01 (P0) says an "authorized customer" creates tickets. Nothing says how a customer becomes authorized. "Public anonymous ticket creation" is a non-goal, so some enrollment must exist.
- **Priority conflict:** every plausible mechanism (invitation, join link, shared portal) needs a second user to enter an organization, but invitations (ORG-05/06) are P1 and sit in the "Complete v1" release phase (§15), _after_ "Core helpdesk". The core flow cannot be exercised end-to-end in the milestone that is supposed to deliver it.
- SPEC §21(3) suggests customers become `memberships` rows with role `customer`. That is workable but has a real hazard: any policy written as "is a member of the organization" then grants a customer staff-level reach. This is a classic way for multi-tenant products to leak.

_Recommendation:_ decide the enrollment mechanism now (options in PRD §14, OD-01). My recommendation is **invite-only customers reusing the invitation mechanism**: the smallest new surface and no new public endpoint. If so, pull the minimal invitation create/accept flow forward into Core helpdesk.

_Changed in docs:_ new requirement ORG-10 (P0, marked open); release approach re-sequenced; SPEC §7.2 requires capability helpers (`is_staff`, `is_customer`) rather than a bare membership check, with a test across every table. **Open: OD-01.**

#### F-02 — Direct access to the database through Supabase's Data API is never addressed, and the DB role strategy is not fail-closed

_References:_ SPEC §2, §6.1–6.4, §7.3, §10, §20 (Spike A, release blockers); PRD §9, §11.

The design places business rules (transition policy, audit-event writes, validation) in Next.js server code and uses RLS for row visibility. That is only coherent if Tcktr's server is the _only_ way to reach the tables. According to Supabase's documentation (Appendix A, items 7–8), the Data API (PostgREST) reaches any table to which the `anon`/`authenticated`/`service_role` roles hold privileges, and on existing projects new tables in `public` receive such privileges by default; a platform change from 2026-04-28 makes exposure opt-in for newly created projects. I could not determine which behavior applies to your project.

If the tables are reachable, any signed-in user can call the REST endpoint with their own token and the public key and perform whatever the _RLS policy_ permits, bypassing the transition policy, audit atomicity and every server-side rule. RLS policies normally describe who can see/modify rows, not what workflow is legal. That would also falsify success criterion PRD §12(6)/(7) in spirit ("fail at the database boundary") without any single test failing.

Related, in SPEC §6.1/6.2: "use a role subject to RLS" is stated as a requirement but not constrained so as to **fail closed**. The community pattern for Drizzle (Appendix A, item 3) switches role inside a transaction from a connection that is by default privileged; if a developer forgets the wrapper once, the query silently runs with the default role and RLS is bypassed. SPEC §20's "any ordinary user operation that silently bypasses RLS" blocker describes the failure but nothing in the design prevents it.

_Recommendation:_ (1) keep the Data API closed for domain tables (no grants/unexposed schema); (2) run request-path queries under a dedicated non-owner, non-`BYPASSRLS` role; (3) make the default connection identity unable to read domain tables so a missing wrapper errors out; (4) add tests: unwrapped query fails, and the Data API with a normal user token cannot touch domain tables. The alternative (Data API open, all rules enforced in the database) is legitimate but means much more database-side logic; if you take it, say so explicitly.

_Tradeoff worth recording:_ the simpler-on-paper alternative of using the Supabase client with RLS (SPEC §6.4) makes the Data API _the_ data path, so it inherits this issue in full. Drizzle's real advantage here is that it lets you close that door. That is a good reason to keep Drizzle, **if Spike A succeeds**.

_Changed in docs:_ new SPEC §6.2 (roles, Data API closure, fallback), §6.3–6.4 rewritten, Spike A and release blockers extended, PRD §9 and §12(10) added, new design principles 8–9. Everything is tagged **[PROPOSED]** / Spike A, not asserted. **Open: TQ-02.**

#### F-03 — "Internal notes are never visible to customers" is not guaranteed by the derived-record designs

_References:_ PRD §9 ("Attachments inherit the access rules of their parent ticket"), ATT-03, §6 (Internal note), MSG-04, §12(5); SPEC §8.6–8.9, §12, §13, §15, §20.

The rule is correctly a release blocker, but the designs around it have holes:

- **Attachments:** PRD §9 and SPEC §12 authorize downloads "against the parent ticket". A customer legitimately has access to their ticket. If an agent attaches a file to an internal note, ticket-level authorization lets the customer download it. SPEC §8.7's nullable `message_id` makes this worse by allowing "ticket-level" attachments with no message at all.
- **Events/audit:** `ticket_events` payloads (SPEC §8.8) can contain or hint at note content; the PRD does not say whether customers can see ticket history at all.
- **Notifications:** a payload with a message snippet, or a notification for an internal-note event delivered to a customer, leaks the same thing (SPEC §8.9). Notifications also outlive membership: a removed member could still read old ones unless checked at read time.
- The PRD makes the requirement conditional ("if implemented", MSG-04, §12(5)) while SPEC §15/§20 treat it as unconditional. The conditionality is risky: retrofitting a visibility column and policies later is a change to the most sensitive boundary.

_Recommendation:_ model message visibility from the first migration regardless of whether the UI ships; attachments belong to messages only and inherit message visibility; events and notifications are staff-only by default and carry ids, not content; notifications are re-checked at read time; add leak tests for each derived record.

_Changed in docs:_ new MSG-06; ATT-01/03, NOT-03, AUD-05 reworded; SPEC §8.6–8.9, §12 and the release blockers updated; success criteria extended. **Open: OD-02 (ship or defer), OD-07 (what customers see).**

#### F-04 — Operations that cannot work under plain RLS are not enumerated

_References:_ PRD §9 ("narrowly scoped, justified, and tested"), ORG-01, ORG-06; SPEC §6.1, §7.4, §8.3, §8.9, §20 ("silently bypasses").

Several required operations need a controlled exception, and they include the very first P0 feature:

- **Organization creation (ORG-01):** the creator is not yet a member, so "members may insert memberships" cannot permit creating the first owner membership.
- **Invitation acceptance (ORG-06):** the accepting user is not yet a member.
- **Notification creation (NOT-01):** the actor writes rows for another user, while NOT-03 says users only touch their own.
- **Profile provisioning (AUTH-04)** and **Storage policy lookups** (Storage runs as `authenticated`, which should not hold table privileges, see F-02).

The documents forbid silent bypass but never say how these _explicit_ bypasses will be done. Left unwritten, implementers will improvise with an elevated connection, exactly the pattern the rules are meant to prevent.

_Recommendation:_ a short **privileged operations register** (what, why, mechanism, guardrails, test). Each entry should be a narrow `SECURITY DEFINER` function or a narrowly scoped role, with pinned `search_path` and restricted `EXECUTE`. Any privileged operation not in the register is a release blocker.

_Changed in docs:_ new SPEC §6.5 (seven entries), release blocker added, ADR added. **Open: TQ-12 (mechanism).**

#### F-05 — Membership lifecycle is undefined, and the FK-based integrity claims are overstated

_References:_ PRD ORG-07/08/09, TKT-05, §14 ("Ownership transfer"); SPEC §7.1, §8.3, §8.5 ("Assignee must be an eligible team member", "Customer must be authorized"), §9.

- The PRD speaks of members being "removed or suspended" (ORG-08) but never says what happens to their tickets, assigned tickets, or authored messages. The schema must choose `ON DELETE` behavior _now_: if removal deletes the membership row and tickets reference it, the delete is either blocked by the FK or, if cascading, destroys ticket history (SPEC §9 itself warns against this).
- SPEC §8.5 claims tenant-aware composite FKs make the assignee "an eligible team member" and the customer "authorized". As far as I know from PostgreSQL's rules (general knowledge, not re-tested here), a foreign key checks only that a matching row exists. It cannot require `role = 'agent'` or `status = 'active'`, because a foreign key cannot reference a constant or a partial unique index. A suspended customer, or a _customer_ assigned as assignee, would satisfy the FK.
- One role per user per organization is implied (unique `(organization_id, user_id)`) but not stated.

_Recommendation:_ removal is a status change (`active|suspended|removed`); membership rows are never hard-deleted once referenced; eligibility is enforced by validation triggers (or an alternative listed in the SPEC); suspending/removing a member unassigns their tickets in the same transaction (default pending OD-05).

_Changed in docs:_ PRD §5, §6, ORG-08 rewritten; SPEC §8.3, §8.5 rewritten with the three enforcement options; §9 delete behavior made explicit. **Open: OD-05, TQ-05.**

### Major

#### F-06 — The capability matrix is not precise enough to write RLS from, and two documents disagree

_References:_ PRD §5.2–5.3, TKT-03/05/06; SPEC §7.2 matrix ("Limited", "Policy-defined", "Limited/No"), §10, §22 ("matrix approved").

- Cells such as "Limited", "Policy-defined" and "Limited/No" cannot be compiled into policies.
- **Inconsistency:** PRD §5.3 and TKT-06 say agents update priority; SPEC §10 lists "whether priority changes are available to agents" as an open question. I resolved this toward the PRD, which is the requirements authority.
- "Tickets available to the support team" (PRD §5.3) does not say whether agents see all tickets. The SPEC assumes yes.
- "View audit history" conflated ticket history (agents need it, PRD §5.3) with organization audit (admins).
- Authorization is deliberately implemented twice (application policy and RLS), which invites drift.

_Recommendation:_ an explicit matrix with every cell filled or marked open, split rows for ticket history vs organization audit, and a single machine-readable source that drives both application-policy and RLS tests.

_Changed in docs:_ SPEC §7.2.1 rewritten. **Open: OD-06** (agent visibility, who can assign others, audit visibility).

#### F-07 — "Active organization" is never specified

_References:_ PRD ORG-03; SPEC §4.1 (`(workspace)`/`(customer)` route groups with no org segment), §14.

Switching organizations is a P0 requirement, but nothing says how a request learns which organization it targets. Cookie- or client-state-based "current organization" is easy to get subtly wrong (stale tabs, mismatched client state, caching).

_Recommendation:_ organization in the URL (`/o/[orgSlug]/…`), resolved to an id and verified against active membership on every request; "last used" cookie only as a redirect hint. It also makes caching and the "stale tenant data" test (SPEC §14) mostly structural.

_Changed in docs:_ SPEC §4.1, §4.3, §11. **Proposed (TQ-07).**

#### F-08 — The audit model has a hole and mixes two concerns

_References:_ PRD AUD-01..04, §5.2; SPEC §8.8 (`ticket_events` only), §9, §16.

- AUD-02 requires recording membership and invitation changes, but the only event table is `ticket_events` (ticket-scoped).
- Who may read events (agents? customers?) is unspecified.
- Events are P1 while ticket mutations are P0. If the event write path is retrofitted after mutations exist, every mutation has to be revisited, and "events and state cannot drift apart" (PRD §11) is hardest to get right retroactively.

_Recommendation:_ one append-only, tenant-scoped `audit_events` table (nullable `ticket_id`), staff-only by default; build the write path with the first mutation; choose app-written vs trigger-written events in an ADR (triggers cannot be bypassed by a second code path; application code is easier to test).

_Changed in docs:_ PRD AUD-05/06; SPEC §8.8 replaced. **Open: OD-07, TQ-06.**

#### F-09 — Email verification, invitation delivery and the email stack are inconsistent

_References:_ PRD AUTH-01, ORG-05/06, NOT-04, §14 ("Invitations"); SPEC §3 (Resend "P1/P2"), §8.4 ("verified email"), §13 ("Email … not required for the initial foundation").

- ORG-06 requires acceptance "only by the intended identity" and SPEC §8.4 requires matching the **verified** email, but no requirement makes email verification mandatory. If a project allows sign-up with unverified email, anyone can register `victim@example.com` and accept that invitation if they get the link. The invitation token alone becomes the only barrier.
- ORG-05 says "invite people by email". The SPEC treats email sending as optional/deferred, so it is undefined whether Tcktr sends the message or the inviter shares a link.
- Supabase Auth's own emails (confirmation, password reset, AUTH-03 is P0) are a separate mechanism and not discussed.

_Recommendation:_ make verified email a hard precondition of invitation acceptance (strengthening, not scope creep); decide invitation delivery (a copyable link keeps email out of v1); confirm the Auth email-sender configuration in Spike B.

_Changed in docs:_ AUTH-07, ORG-05 wording; SPEC §5, §13; Resend deferred in §3. **Open: OD-08.**

#### F-10 — Realtime is in the stack but no requirement needs it

_References:_ PRD §14 ("Realtime", open), no functional requirement; SPEC §2, §3, §13, §19, §21(8).

Every functional requirement is satisfiable with refresh/navigation. Per SPEC principle 7 ("do not introduce infrastructure before a requirement needs it"), Realtime should not be baseline. It also carries a documented hazard (Appendix A, item 5): Postgres Changes does not apply RLS to DELETE events; Broadcast/Presence need their own policies on `realtime.messages`.

_Changed in docs:_ Realtime removed from the baseline (constraints retained in SPEC §13 for later). **Open: OD-11** (my recommendation: no realtime in v1).

#### F-11 — Session verification and claim propagation need to be specified precisely

_References:_ SPEC §5 ("verified server-side session/token"), §6.2 steps 1–5.

- Supabase documents `getClaims()` (signature verification) and `getUser()` (round trip to the Auth server) as different guarantees, and warns against trusting `getSession()` on the server (Appendix A, item 2). A third-party article adds that an access token remains acceptable under `getClaims()` until it expires even if the user has signed out or been banned (consistent with local signature verification; not independently confirmed).
- The community Drizzle recipe shown in Appendix A item 3 injects claims obtained by _decoding_ a token. Decoding is not verification. The claims put into `request.jwt.claims` must come from the verified result.
- Membership and role must not live in JWT claims or metadata: they would stay valid until expiry and break PRD ORG-08 ("immediate loss of access").

_Changed in docs:_ SPEC §5 (verification per operation; verified-claims rule; roles from the database only). **Proposed (TQ-11).**

#### F-12 — Ticket description and attachment model are left undecided

_References:_ PRD TKT-02 ("description"), ATT-01 ("ticket/message"); SPEC §8.5 ("`description` or initial message reference"), §8.7 (nullable `message_id`).

Two places for the same content (a `description` column and messages) double the visibility, audit and attachment logic. Ticket-level attachments also cause F-03.

_Recommendation:_ the initial description is the first public message, created atomically with the ticket; attachments attach to messages only; messages immutable in v1 (no edit/delete in the PRD).

_Changed in docs:_ SPEC §8.5–8.7. **Proposed (TQ-08).**

#### F-13 — The ownership model is ambiguous

_References:_ PRD §5.1, ORG-09, §14 ("Ownership transfer"); SPEC §7.2 footnote, §8.3, §21(4).

"At least one owner" implies multiple owners are possible, yet transfer, leaving and promotion are all out of scope. If there is one owner and no transfer, the invariant becomes structural (a partial unique index plus "owner row cannot change") and the concurrency problem in SPEC §21(4) disappears. If there can be several, a locked constraint trigger is needed.

_Recommendation:_ decide single vs multiple owner. I lean single owner, no transfer in v1.

_Changed in docs:_ PRD ORG-09 flagged open; SPEC §8.3 gives both implementations. **Open: OD-04, TQ-04.**

#### F-14 — Priority and consistency problems inside the PRD

_References:_ PRD TKT-07/08, §11 (Performance), ORG-07/08, §13 vs DASH-04, §15, AUD (P1) vs TKT (P0), §8.

- TKT-07 (P0) lists tickets with filters while TKT-08 (pagination, P1) is deferred, yet §11 forbids unbounded lists. Fixed: TKT-08 is P0.
- ORG-08 (P0, loss of access) depends on ORG-07 (P1, the actions). Clarified: the enforcement is P0, the actions are P1, verified by tests that set membership state directly.
- §13 lists duration metrics "to demonstrate" while DASH-04 defers them to P2. Split explicitly.
- §8 says the transition matrix is "an implementation gate" without offering one. I added a **proposed** matrix to be accepted or amended, because a gate with no draft tends to be resolved by whoever writes the code first.

_Changed in docs:_ as above. **Open: OD-03.**

#### F-15 — The test database and SQL-only objects are unplanned

_References:_ SPEC §15, §18, §22 ("CI runs … relevant tests").

Integration tests must run against real Supabase roles and auth functions; a hand-made shim can hide exactly the behavior being tested. Separately, `SECURITY DEFINER` helpers, triggers, grants, `FORCE ROW LEVEL SECURITY` and a custom role may not be expressible in Drizzle's schema DSL (the docs I found show Drizzle's RLS and policy support; I did not confirm trigger/function support). Without a plan, these objects drift between environments.

_Changed in docs:_ SPEC §3, §15, §18 (Supabase local stack proposed; custom migrations plus drift check; ownership of Supabase-managed schemas stated). **Open: TQ-10, TQ-15.**

#### F-16 — No abuse controls are mentioned anywhere

_References:_ PRD §11 (none), ATT-02; SPEC §17 (none).

Open sign-up, customer-created tickets, invitations and file uploads are all spam and cost vectors. I did not invent numbers or features; the revised PRD simply requires that limits exist (values are a product decision).

_Changed in docs:_ PRD §11. **Open: OD-12.**

### Minor

| ID       | Finding                                                                                                                                                                                                                                                                                                                                                                                                     | Refs                         | Change / status                    |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------- |
| **F-17** | **Pooling and parameterization.** Supabase's shared transaction-mode pooler does not support prepared statements (Drizzle needs `prepare: false` there). The design relies on a transaction-local role switch, which must be tested in the _chosen_ pooler mode. Community recipes build claim-setting SQL by string interpolation; claims and role must be bound parameters or constants.                  | SPEC §6.2–6.3                | SPEC §6.3–6.4 rewritten. TQ-01.    |
| **F-18** | **Concurrency and idempotency are "consider"/"safely" with no mechanism.** Proposed a `version` column with compare-and-swap (stronger than `updated_at`) and a client-generated request id for creation.                                                                                                                                                                                                   | PRD §11; SPEC §9             | SPEC §9. TQ-13/14.                 |
| **F-19** | **Outbox is unnecessary in v1.** In-app notifications are database rows written in the same transaction, which is already durable. Resolves SPEC §21(9) for v1; revisit only if email is added.                                                                                                                                                                                                             | SPEC §11 step 8, §13, §21(9) | SPEC §13.                          |
| **F-20** | **Storage mechanics.** Signed URLs are not re-checked after minting (documented), so removal of a member does not revoke an issued URL: keep lifetimes short. Direct-to-Storage uploads mean the server never sees the bytes, which conflicts with "validate type/size on the server". Policies on `storage.objects` run as `authenticated`, so they need a narrow helper function instead of table access. | SPEC §12                     | SPEC §12; Spike C extended. TQ-09. |
| **F-21** | **Delete behavior.** The PRD defers retention to "before production use", but foreign-key `ON DELETE` rules are needed at schema time. Default to `RESTRICT` for history; v1 has no delete feature in its requirements.                                                                                                                                                                                     | PRD §14; SPEC §9             | SPEC §9. OD-10.                    |
| **F-22** | **Notification triggers are undefined ("relevant ticket activity").** An event → recipient table is needed before NOT-01 can be built or tested.                                                                                                                                                                                                                                                            | PRD NOT-01                   | Open. OD-09.                       |
| **F-23** | **Profile visibility and provisioning.** A customer must not be able to enumerate staff or other customers through `profiles`; profile creation (trigger vs lazy) is unspecified.                                                                                                                                                                                                                           | PRD AUTH-04; SPEC §8.1       | SPEC §8.1, §6.5.                   |
| **F-26** | **Naming drift.** Next.js 16 renames `middleware` to `proxy` (documented), and current Supabase docs use "publishable"/"secret" key naming next to the legacy `anon`/`service_role`. Updated; confirm which your project uses.                                                                                                                                                                              | SPEC §4.2, §17               | Changed.                           |

### Preferences (take or leave)

- **F-24 — Layout and formatting.** SPEC §4.1 shows both a feature-first tree (`features/*`) and a layer-first tree (`server/policies|services|data`); I restated it feature-first because it leaves less ambiguity. The uploaded Markdown also rendered poorly (the §5 "Needs:" lists collapsed into paragraphs and tables used a non-standard form); both files now use standard Markdown. Purely editorial.
- **F-25 — Human-readable ticket number** (`#123` per organization). Not in the PRD, and I did **not** add it as a requirement. Helpdesk UX usually wants it, and it is cheaper to decide before the schema exists (counter strategy, uniqueness). Recorded as OD-13.

## 5. Inconsistencies between the original PRD and SPEC

| #   | PRD v1.0                                                  | SPEC v1.0                                                     | Resolution in v1.1                                          |
| --- | --------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | Agents update status **and priority** (§5.3, TKT-06)      | Whether agents can change priority is open (§10)              | Follow PRD: yes (F-06)                                      |
| 2   | AUD-02 records membership/invitation changes              | Only `ticket_events` exists (§8.8)                            | Single `audit_events` (F-08)                                |
| 3   | Internal notes optional (MSG-04, §12(5))                  | Internal-note leak tests and blocker unconditional (§15, §20) | Visibility modeled from the start; shipping is OD-02 (F-03) |
| 4   | "Attachments inherit ticket access" (§9)                  | Authorization against the parent ticket (§12)                 | Inherit **message** visibility (F-03)                       |
| 5   | Realtime listed as an open decision (§14); no requirement | Realtime is a baseline technology (§3)                        | Removed from baseline (F-10)                                |
| 6   | Invite "by email" (ORG-05); no verification requirement   | Match verified email (§8.4); email deferred (§13)             | AUTH-07; OD-08 (F-09)                                       |
| 7   | Customer authorized to submit (TKT-01, P0)                | Same `memberships` table proposed (§21(3))                    | OD-01 / TQ-03 (F-01)                                        |
| 8   | Duration metrics "to demonstrate" (§13)                   | n/a (DASH-04 is P2)                                           | Split; durations P2 (F-14)                                  |
| 9   | Pagination P1 (TKT-08) while §11 forbids unbounded lists  | Consider indexes/pagination (§9)                              | TKT-08 → P0 (F-14)                                          |

## 6. Unresolved questions requiring your decisions

I made none of these on your behalf. "Recommendation" is advice. Full option text is in `PRD.md §14` and `SPEC.md §21`.

**Product decisions**

| ID    | Question                                                                                                         | My recommendation                                 | Blocks                     |
| ----- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------- |
| OD-01 | How does a customer become authorized to submit to an organization? (invite-only / join link / open / seed-only) | Invite-only, reusing invitations                  | Schema, Core helpdesk      |
| OD-02 | Internal notes in v1 or deferred?                                                                                | Your call; structure is built either way          | MSG-04 UI                  |
| OD-03 | Ticket workflow: approve the proposed matrix; initial priority setter; closed = immutable?                       | Approve with edits                                | Ticket milestone           |
| OD-04 | One owner or several; transfer/leave in v1?                                                                      | One owner, no transfer                            | Owner invariant            |
| OD-05 | What happens to a removed/suspended member's tickets, assignments and authored content?                          | Status only; unassign their tickets; keep content | Schema freeze              |
| OD-06 | Can agents see all tickets? Assign others? See organization audit log?                                           | All tickets; self-assign; no org audit            | RLS matrix                 |
| OD-07 | What history do customers see; do they see agent names?                                                          | Public messages and status only; display name     | Events, profiles           |
| OD-08 | Invitation expiry/resend/cancel/duplicates; system email vs copyable link                                        | Copyable link in v1                               | ORG-05                     |
| OD-09 | Notification events and recipients                                                                               | Needs your event table                            | NOT-01                     |
| OD-10 | Any user-facing deletion in v1; retention policy before production                                               | None in v1                                        | FK rules; production gate  |
| OD-11 | Any live-update requirement?                                                                                     | None in v1                                        | Stack                      |
| OD-12 | Rate limits; attachment size/type/quota values                                                                   | Your values                                       | Attachments, public launch |
| OD-13 | Human-readable ticket numbers?                                                                                   | Optional                                          | Ticket schema              |

**Technical questions** (TQ-01 to TQ-18 in `SPEC.md §21`) are mostly resolved by spikes. The ones you need to be aware of because they are architectural: **TQ-02** (database roles / Data API closure), **TQ-12** (mechanism for privileged operations), **TQ-05** (how role/status-sensitive references are enforced), **TQ-06** (app-written vs trigger-written audit events).

## 7. Summary of changes made to each document

### `PRD.md` v1.0 → v1.1

- Title now **"Tcktr — Product Requirements Document"**; Tcktr named in the header table and throughout.
- Added a change-tag convention (`[Changed — F-xx]`, `[New — F-xx]`, `[OPEN: OD-xx]`, `[PROPOSED]`) so every revision is auditable.
- **New requirements:** ORG-10 (customer onboarding, open), AUTH-07 (verified email for invitations), MSG-06 (no leakage via derived records), AUD-05/06 (history visibility; event-path sequencing).
- **Reworded:** ORG-05, ORG-08, TKT-02/05, ATT-01/03, NOT-01/03; roles: one role per organization; membership status concept; §9 gains the "every access path" requirement and the privileged-operations pointer.
- **Priority fixes:** TKT-08 to P0; §13 metrics split into v1 counts and P2 durations.
- **New §8.2:** a proposed transition matrix, clearly marked as awaiting approval.
- **§11:** abuse-control requirement (values open). **§12:** success criteria extended (removed member, direct API calls, derived-record leaks).
- **§14 rebuilt** as a decision register (OD-01..OD-13) with options and blocking relationships. **§15:** release phases re-sequenced for the customer-onboarding dependency.
- Formatting repaired. No feature outside the original scope was added.

### `SPEC.md` v1.0 → v1.1

- Title now **"Tcktr — Technical Specification"**; every section status-tagged (`BASELINE`, `DOCUMENTED`, `PROPOSED`, `ASSUMPTION`, `OPEN`).
- **New §6.2** (roles and Data API closure), **§6.5** (privileged operations register), **§4.3** (organization in URL); §6.3–6.4 rewritten (verified claims, bound parameters, pooler mode, fail-closed tests).
- **§5:** verification method per operation; roles never in JWT claims; email verification dependence.
- **§7.2.1:** capability matrix with explicit cells and a single data source for tests.
- **§8 data model:** soft membership status; owner invariant options; tickets without `description`, `version` column; messages immutable; `message_attachments` (message-level); `audit_events` replacing `ticket_events`; notifications re-checked at read time; profile visibility rule.
- **§3, §13:** Realtime removed from baseline; email deferred; outbox dropped for v1; constraints for later adoption retained.
- **§12, §15, §18, §20, §21, §22:** storage mechanics; additional leak/fail-closed/Data-API tests; SQL-only-object handling; extended spikes and blockers; open questions renumbered TQ-01..18 with dependencies; completion criteria expanded.
- Original content that was sound (principles, caching, observability, environment, ADR list) is preserved, extended only where findings required.

## 8. Risks I would watch even after the fixes

- Spike A may reveal that custom-role switching is awkward on hosted Supabase or under your chosen pooler mode. SPEC §6.6 is your escape route; decide early rather than late.
- Two authorization implementations (application and RLS) are a standing drift risk; the single-source matrix (F-06) is the mitigation, and only works if it is actually used.
- RLS policies with per-row helper lookups can be slow; budget time to measure.
- Triggers and `SECURITY DEFINER` functions are powerful and easy to get subtly wrong. Review them with the same care as application security code.

## 9. Final verdict

**Is Tcktr ready for implementation? No, not for feature implementation. It is ready to begin the spikes and the decision work that unblocks it.**

The foundations are good and the gaps are fixable in days, not weeks. In order:

1. **Accept or amend the v1.1 changes** (they are all tagged). Anything you reject should be reverted explicitly, not ignored.
2. **Decide OD-01, OD-04, OD-05, OD-06.** These shape the schema and the RLS matrix.
3. **Run Spike A** (including closing the Data API and the fail-closed test) **and Spike B** (including email-verification behavior). Record the outcome as ADRs. If Spike A fails, choose the §6.6 alternative before writing feature code.
4. **Freeze the capability matrix** (no `[OPEN]` cells) and the **privileged operations register**; only then convert the logical schema into reviewed migrations (with grants, RLS, triggers) and set up CI against a real Supabase-role test database.
5. **Before each milestone:** OD-03 before tickets; OD-07, OD-08, OD-09 before history/invitations/notifications; OD-12 and Spike C before attachments; OD-10 before real customer data.

After step 4, feature implementation can start on Foundation, then Core helpdesk, with the release-blocker tests (cross-tenant, customer-to-customer, internal notes and derived records, direct Data API access, removed members) running in CI from the first week.

---

## Appendix A — What I checked, and where

Checks were made on 2026-12-07 through public web sources. "Vendor" = the product's own documentation. "Third-party" = blog posts, community discussions or guides; treat those as weaker evidence. Statements are paraphrased.

| #   | Claim relied on                                                                                                                                                                                                                                                                                                                                                                                                         | Source type                                                                       | URL                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Next.js 16 renamed `middleware` to `proxy`; `middleware` deprecated; Proxy defaults to the Node.js runtime; Server Functions are handled as POST requests to their route, so a Proxy matcher can miss them.                                                                                                                                                                                                             | Vendor                                                                            | https://nextjs.org/docs/app/api-reference/file-conventions/proxy · https://nextjs.org/docs/pages/api-reference/file-conventions/proxy · https://nextjs.org/docs/pages/building-your-application/routing/middleware               |
| 2   | Supabase SSR guidance: Proxy refreshes the session with `getClaims()`; `getClaims()` verifies the signature (locally with asymmetric keys, via the Auth server with a legacy symmetric secret); `getUser()` makes a network call for a fresh record; do not trust `getSession()` on the server; cached responses carrying a refreshed session cookie can sign users in as someone else. Publishable-key naming is used. | Vendor                                                                            | https://supabase.com/docs/guides/auth/server-side/nextjs · https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=sveltekit                                                                               |
| 2b  | A token for a signed-out/banned user keeps passing `getClaims()` until it expires.                                                                                                                                                                                                                                                                                                                                      | **Third-party** (consistent with local verification; not independently confirmed) | https://dev.to/edtrackai/supabase-getsession-vs-getuser-vs-getclaims-which-to-use-where-1lbi                                                                                                                                     |
| 3   | The ORM-with-RLS recipe: connect, then inside a transaction call `set_config('request.jwt.claims', …, true)` and set a non-bypass role; the default ORM connection role bypasses RLS; settings must be transaction-local so they cannot leak across pooled connections.                                                                                                                                                 | **Third-party / community**                                                       | https://github.com/drizzle-team/drizzle-orm/discussions/2450 · https://makerkit.dev/docs/react-router-supabase-turbo/recipes/drizzle-supabase · https://dev.to/emil_alander_7c/does-prisma-respect-supabase-rls-no-heres-why-k53 |
| 4   | Supabase's shared pooler in transaction mode does not support prepared statements; direct and session-mode connections do; Drizzle with `postgres-js` uses `prepare: false`.                                                                                                                                                                                                                                            | Vendor                                                                            | https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL                                                                                                                                            |
| 5   | Realtime: Postgres Changes enforces RLS for INSERT/UPDATE but **not DELETE**; Broadcast/Presence authorization uses RLS on `realtime.messages` with private channels.                                                                                                                                                                                                                                                   | Vendor                                                                            | https://supabase.com/docs/guides/realtime/postgres-changes · https://supabase.com/docs/guides/realtime/authorization                                                                                                             |
| 6   | Storage: access is governed by RLS on `storage.objects` for all operations including signed-URL creation; uploads are refused without a permitting policy; signed-URL downloads/uploads are not re-checked because policy was evaluated at creation.                                                                                                                                                                    | Vendor                                                                            | https://supabase.com/docs/guides/storage/access-control                                                                                                                                                                          |
| 7   | Data API reachability = Postgres grants to `anon`/`authenticated`/`service_role` _plus_ RLS for rows; on existing projects new `public` tables get default grants; revoking grants (or using an unexposed/dedicated schema) removes exposure.                                                                                                                                                                           | Vendor                                                                            | https://supabase.com/docs/guides/api/securing-your-api · https://supabase.com/docs/guides/database/hardening-data-api                                                                                                            |
| 8   | Platform change (announced 2026-04-28) making Data API exposure opt-in for newly created projects; existing tables keep their grants.                                                                                                                                                                                                                                                                                   | Vendor changelog                                                                  | https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically                                                                                                                    |
| 9   | Drizzle supports `enableRLS()`, `pgPolicy`, roles (`.existing()`), Supabase role/table helpers, and linking policies to Supabase-managed tables.                                                                                                                                                                                                                                                                        | Vendor                                                                            | https://orm.drizzle.team/docs/rls                                                                                                                                                                                                |
| 10  | One guide reports that `drizzle-kit push` (version tested by that guide) produced policies without their `USING`/`WITH CHECK` expressions, whereas `generate` + `migrate` did not.                                                                                                                                                                                                                                      | **Third-party** (Neon docs about Drizzle)                                         | https://neon.com/docs/guides/rls-query-execution                                                                                                                                                                                 |

## Appendix B — Not verified (do not treat as established)

- That any of the proposed role, grant and `SET LOCAL ROLE` arrangements works on your hosted Supabase project and chosen pooler mode (including EXECUTE rights of a custom role on Supabase's auth helper functions, and `FORCE ROW LEVEL SECURITY` behavior).
- Which Data API default privileges apply to _your_ project (depends on its creation date and settings).
- Supabase Auth settings: how to require verified email, JWT lifetime, and whether the default email sender suits production traffic.
- That Drizzle Kit can or cannot manage triggers, `SECURITY DEFINER` functions and grants (only RLS/policy/role support was confirmed).
- PostgreSQL foreign-key limitations (no constants, no partial unique index target): stated from general PostgreSQL knowledge, not re-checked here.
- Platform request-size limits that affect proxying uploads through Next.js on Vercel.
- Performance of policy helper functions at your data volumes.
- Next.js 16 caching behavior beyond what Appendix A item 1 covers.
