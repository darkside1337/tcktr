# Visual audit 2 — execution plan

**Branch:** this plan lands on `refactor/visual-audit`; each audit runs on its own package branch from that tip, and the fixes land on a fix branch after the owner approves the decisions. Never `main` directly.
**Basis:** four read-only audits of the running app against the Doop canvas `1Zrgvw7P9K`, covering every screen built outside the ticket flow, at 1440 and 390.
**Status:** A0–A3 are complete and reconciled (68 findings: 43 code, 19 frame, 5 doc, 1 deviation; no blocker). The decisions are locked in §7 and the fixes are in progress. Findings and evidence live in `/tmp/opencode/audit2/`.

This is the follow-on to [visual-audit.md](visual-audit.md). That slice audited the ticket flow (P-08 to P-12) and is complete; this one covers what S-00 to S-05 built elsewhere. The method, the evidence discipline and the "report first, fix on decision" rule are inherited, not repeated.

## Outcome

Every built screen outside the ticket flow matches its approved frames in composition, geometry, type, tokens and state treatment, without regressing behaviour, accessibility or the contracts S-00 to S-05 established. Where a frame and a document disagree, the disagreement is escalated to an owner decision, never settled silently by the auditor ([UI-REFERENCE §2](../UI-REFERENCE.md)).

The audit itself changes no code. Fixes start from the locked decisions table (§7) and land as one green commit per shared contract, the way the first audit landed.

## 1. Auditable inventory

Nine surfaces are built and un-audited. Frame ids are from [UI-REFERENCE §6](../UI-REFERENCE.md); the canvas stays authoritative.

| Surface                        | Route                          | Slice      | Frames (screen only)                                                 | 390 frame                  |
| ------------------------------ | ------------------------------ | ---------- | -------------------------------------------------------------------- | -------------------------- |
| P-01 Sign in                   | `/login`                       | S-00, S-02 | `r47nZ5JGfl`, `DEQaDBzyO6`, `gDr-OCUoKE`                             | `yCrG28HXA0`               |
| P-06 Invitation acceptance     | `/invite/[token]`              | S-02       | `bbyDFmfiXi`, `B-KBcv7K_8`, `ja1ZhsQE07`, `xOYBxeRJQD`               | `_l0C8LMPbD`               |
| P-07 Organisation selection    | `/organisations`               | S-00       | `I962RpqFcK`, `lMESMZFfPk`, `WsyNOikB5w`                             | `TCYoY2Iul4`, `r_tPvJ-NzH` |
| P-14 Invitations               | `/o/[orgSlug]/invitations`     | S-02       | `Rxlauo7Qng`, `doMb8v6WYL`, `sS4xY9NvzV`, `pF-fsHl11D`, `wbp828Z9ns` | `7kRKfdX6p3`, `gdIiVt_mEZ` |
| P-15 Organisation settings     | `/o/[orgSlug]/settings`        | S-01       | `9Mj8nvgSsQ`, `Cx3mdpUaPC`, `W14-AE_ycE`, `Ro1dsMJ_UV`               | `dWtDepAnSP`               |
| P-21 Not found and no access   | `not-found`, `/o/[orgSlug]/**` | S-00, S-01 | `wYMT5ru2Cz`, `RQn38AuaSy`, `veZSCRfTcx`                             | `VFcVMaAdjN`               |
| P-22 Error and session expired | `error.tsx`, action states     | S-00, S-03 | `Y2UqjN-FYb`, `osXnE37bn1`                                           | `Z9p2Uhylvx`               |
| P-23 Access denied for role    | staff and customer routes      | S-01, S-02 | `PjDahsqRkC`, `JrwhYgJsjO`                                           | `IitS63ppBE`               |

Thirty-seven screen frames. Light frames are listed only to be marked un-auditable (§3.4).

## 2. Out of scope

| Excluded                                                                                  | Why                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P-13 members, P-16 dashboard, P-17 audit, P-18 notifications, P-19 profile, P-20 deletion | Not built. They are porting work for S-06 to S-12; auditing a frame ahead of the code is a design review, not a visual audit.                                                                       |
| `/design-system`                                                                          | The Atlas reference page, not a screen with a frame. A token or contrast pass there is a different, document-level check. Owner excluded it.                                                        |
| 834 tablet                                                                                | No built screen has an 834 frame. [UI-REFERENCE §4](../UI-REFERENCE.md) reserves 834 for P-10, P-13 and P-17; only P-10 is built and was audited in the first slice.                                |
| Light reading in the browser                                                              | `ThemeToggle` and the per-browser reading are specified but unimplemented ([ADR-0016](../adr/0016-reading-preference.md)), so every light frame is un-auditable by measurement. Record, do not fix. |
| Canvas edits                                                                              | The frames are the target. A frame that is wrong is reported, not redrawn.                                                                                                                          |
| Behaviour, copy and schema changes the frames do not ask for                              | The audit finds drift; it does not invent product.                                                                                                                                                  |

## 3. Method

### 3.1 Evidence

Each package writes one file: `/tmp/opencode/audit2/A0.md` … `A4.md`. The consolidated finding list and the measurement table live in `/tmp/opencode/audit2/FINDINGS.md`. The first audit's `/tmp/opencode/audit/` is not reused or overwritten.

### 3.2 Reading a frame

`get_frame_screenshot` for the visual, `get_frame` for structure and copy, `get_component` for one primitive. Report the frame id and, where geometry matters, the measured frame value next to the measured app value. Never port markup.

### 3.3 Measuring the app

The Playwright probe harness from the first audit (`/tmp/opencode/s05/measure*.mjs` pattern) against `localhost:3100`:

- 1440 and 390 for every screen; a 390 check is the frame's reflow, not a browser resize alone.
- Geometry from `getBoundingClientRect`, computed styles for type, radius and colour; tokens read from the running page, never hard-coded in the probe.
- Content state driven through the real UI or a real fixture, never by editing the DOM as the primary evidence.
- Axe via the existing `expectNoBlockingAxe` path where a spec covers the screen; note where it does not.
- One clean load per screen: console errors and hydration warnings must be zero. A warning produced by the auditor's own manipulation is not a finding.
- `settle` waits for finite animations before geometry and axe ([tests/support/geometry.ts](../../tests/support/geometry.ts)); the same rule applies to every new scan.

### 3.4 States that cannot be reached locally

The local stack has no external identity provider ([PROGRESS](../PROGRESS.md)), so P-01's redirecting and provider-error states, and any rate-limited wait, are unreachable. For those: compare composition, copy and control treatment only, and mark the row `unreachable locally — structural only`. Do not seed a fake state to manufacture a match.

Light frames are marked `un-auditable until ADR-0016 lands` and are not a finding.

### 3.5 Finding classes

Every row carries a class and a severity:

| Class       | Meaning                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------- |
| `frame`     | The frame contradicts DESIGN, FLOWS or its own component contract. Needs a canvas change, not code. |
| `doc`       | Code and frame agree; UI-REFERENCE, DESIGN or FLOWS is stale.                                       |
| `code`      | Code drifts from an approved frame.                                                                 |
| `deviation` | A deliberate, already-recorded difference. Re-confirmed, not re-litigated.                          |

Severity: `blocker` (wrong screen or broken state), `material` (visible geometry, type, token or copy drift), `minor` (a pixel or a label nothing depends on).

### 3.6 Report-only until the decision gate

A0 to A3 produce evidence and findings. No repository file changes, no "obvious fix on the way past". A finding that looks like a one-line fix is still a finding.

## 4. Work packages

### A0 — Shell and cross-cutting (serial, first)

Every later package measures inside this shell, so it runs alone and lands first.

- Header 56, full bleed at 1440; staff rail 200 with the active item; main 1240 with 1176 content and 32px gutters; customer header inset (x 280, 880) and no rail; 390 header, navigation sheet and account menu sheet.
- `SidebarNav`/`SidebarNavItem` states, focus rings, skip link target, 44px coarse targets, reduced-motion behaviour, `data-doop-theme` handling.
- Frames: `11uMTywrFM` (staff chrome and nav sheet), `Qbej-nlQ15`/`taTHH7cRMr` (phone header and sheet), `dWtDepAnSP` (phone settings foot), `PjDahsqRkC` (in-shell state chrome).
- Deliverable: one shell measurement table that A1–A3 cite instead of re-measuring the chrome, plus a verdict on light-reading feasibility.

### A1 — Auth and organisation (P-01, P-06, P-07)

All three are `AuthShell`, `AuthCard`, `OrgPickerRow` and the auth-composition dialogs; they share primitives, so they share a package.

- P-01: card 400 at x 520, y 289; lockup at 22px; one `GoogleButton`; notice slot; 390 card at 358.
- P-06: card 400 at x 520, y 200, 524 tall; `InviteDetails` facts panel; accept control and its pending label; `AccountLine` and `QuietAction`; expired and wrong-account copy.
- P-07: card 342 tall for two organisations; `OrgPickerRow` monograms; create `Dialog` at 520 and its validation frame; 390 rows and dialog form.
- Also: the creators' redirect behaviour that the frames imply (one organisation passes through, invitation returns to P-06) is checked as a journey, not as a pixel.

### A2 — Admin (P-14, P-15)

The staff shell plus `SettingsSection`, `RowMenu`, `CopyField` and `ConfirmDialog`.

- P-14: create section 720 wide at y 174; full-width list 1176 by 234 at y 577; one-time link; row menu by status; 390 blocks full width with 130px stacked rows and the two tall phone frames.
- P-15: two 720 sections left-aligned at y 150 and y 581; Save and Discard inert until dirty; slug confirmation; 390 sticky foot with Discard restored below the primary.
- Record as intentional, not as drift: S-02 renders `Revoke` disabled with its later-release reason; there is no deletion, billing or ownership control.

### A3 — State family (P-21, P-22, P-23)

One `StateSurface`, three uses. Cheap to measure, easy to get wrong.

- P-21: 480 surface centred, `h1` 34/44 at x 510 y 392, bare (no shell), 390 at 358.
- P-22: in-shell inline block, title demoted to `aria-level="2"`, no second `h1`.
- P-23: rendered in shell for the person's own role; staff rail or customer header; exit to queue or requests.
- The rule the audit enforces: unknown route, unknown slug, no membership and another customer's ticket all return the same P-21 surface; no 404-versus-403 distinction is introduced anywhere.

### A4 — Consolidation and decision gate

- Deduplicate findings across packages (a shared shell row found twice becomes one row citing both).
- Re-measure every `code` finding once, after the full set is known, so a fix list is not built on a misread selector. The first audit's summary-band false positive is the precedent.
- Produce the decisions table in §7 with one row per decision, each naming its consequence in DESIGN, UI-REFERENCE or FLOWS.
- Present the table to the owner. **No fix is written before it is approved.**

## 5. Fixtures and environment

| Need             | How                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server           | `pnpm run dev` on 3100 with the worktree's `.env.local`; stop it before any `verify:full`, because Playwright does not reuse an existing server. |
| Database         | `.env.test` copied from the parent checkout; never run bootstrap, reset, migrate or seed.                                                        |
| Session          | `POST /api/test/session` with `e2e+demo-*@example.test` / `Demo-pass-2026-aA1!`.                                                                 |
| P-07 empty       | A signed-in user with no membership.                                                                                                             |
| P-07 many        | A signed-in user with two staff organisations.                                                                                                   |
| P-06 valid       | A live pending invitation token and the matching verified address.                                                                               |
| P-14, P-15, P-23 | An owner or admin, plus an agent on an admin route.                                                                                              |

Verify each fixture exists before its package starts. A missing fixture is a blocked package, not a reason to fabricate a state.

## 6. Order, parallelism and effort

```
A0 (serial)
   ├── A1 ─┐
   ├── A2 ─┼── A4 (serial) ── owner approval ── fix packages
   └── A3 ─┘
```

A1, A2 and A3 touch no common file and can run concurrently. Rough effort per package: A0 half a pass, A1 and A2 one pass each, A3 half a pass, A4 half a pass. Fix effort is unknown until the decisions table exists and is not estimated here.

## 7. Decisions (locked at A4)

Continues the numbering of the first audit, which used D1–D5. Findings are cited by their audit id; the evidence is in `/tmp/opencode/audit2/`.

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Consequence                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D6  | **One focus contract.** Every control and every `buttonVariants()` link draws a solid 2px `focus` ring at 2px offset; the rail item's ring clears 3:1 on its surface.                                                                                                                                                                                                                                                                                                                                              | Fixes A1-01 and A0-05 at the primitive, so A2's and A3's reproduced rows close with the same change.                                                                                                                                                                                            |
| D7  | **Control type and scale.** `Button` labels 13/20/500; `Input` values 16px; disabled buttons are `surface` with no border; dialog title 22/30 and description 16/26.4.                                                                                                                                                                                                                                                                                                                                             | A1-14, A1-15, A2-12. The design system and the frames already agree; the code does not.                                                                                                                                                                                                         |
| D8  | **Two dialog tiers.** The P-07 create `Dialog` stays 520 (UI-REFERENCE), the confirmation `AlertDialog` becomes 440 (both confirmation frames); the phone footer is one row of paired actions; both trap focus.                                                                                                                                                                                                                                                                                                    | A1-02, A1-03, A1-04, A2-15. The frame's 440 for the 520 tier is a frame defect; the `AlertDialog`'s 384 is code drift.                                                                                                                                                                          |
| D9  | **P-07 validates on the field only.** No summary above the fields.                                                                                                                                                                                                                                                                                                                                                                                                                                                 | A1-05; UI-REFERENCE already says field-only.                                                                                                                                                                                                                                                    |
| D10 | **Customer shell: take the frame's additions that FLOWS allows.** The lockup returns, `My requests` carries its current state, and the account trigger is avatar-only. The organisation switcher and role chip stay, `New request` stays in the P-09 page header, and the phone page head stays at 32px. The header band is full-bleed with an 880 inner.                                                                                                                                                          | A0-01, A0-02 (in part), A0-15. FLOWS §2.2 says `New request` is not in the top bar and principle 3 puts the role in the persistent header, so the frame's plain organisation line and in-bar `New request` are frame defects (D15). A0-12 is the same frame conflict as A0-11 and is not fixed. |
| D11 | **State family.** Page surface stays 480/34/16 (DESIGN, UI-REFERENCE, code, tests); the frame's 560/36/19 is a frame defect. Inline surfaces get 32px padding and a bare glyph; P-21 gets a context exit plus the account/sign-in action; the generic copy for all four entry states stays.                                                                                                                                                                                                                        | A3-01, A3-02, A3-03, A3-04, A3-05, A3-06, A3-07, A3-08.                                                                                                                                                                                                                                         |
| D12 | **P-22 session expiry renders its framed state.** A reply after the session is lost replaces the composer with the read-only `Saved reply` card and a sign-in action.                                                                                                                                                                                                                                                                                                                                              | A3-10. The action already distinguishes the error, so this is presentation plus one state branch.                                                                                                                                                                                               |
| D13 | **Admin screens.** P-14 stacks email over role with the helper line and puts the one-time link in a 390 column (or in place of the form at 390); the section heading is "Invite a member"; the empty list loses its icon; `InlineNotice` puts the title on its own line; the error summary takes the frame's radius, padding, glyph, title size and inline error links; P-15's help gap and `h2`→body spacing match.                                                                                               | A2-01, A2-02, A2-04, A2-09, A2-11, A2-13, A2-14, A2-16.                                                                                                                                                                                                                                         |
| D14 | **Accepted, not fixed.** The rail queue count needs a shell-level aggregate; the invitation role defaults to Customer (least privilege); the repeated-failure `Clear filters` state has no trigger; the light frames stay un-auditable until ADR-0016.                                                                                                                                                                                                                                                             | Recorded in PROGRESS with the reason.                                                                                                                                                                                                                                                           |
| D15 | **Frame defects go to the canvas, not the code.** `OrgPickerRow` 64/72 vs 56, `InviteDetails` stacked rows, `AccountLine` placement and content, P-06 expired/wrong-account copy, P-01's 390 caption, `QuietAction` width, P-07's 440 dialog, `InvitationRow`'s monogram and inviter line, the empty-state CTA, 24px inter-section gaps, the 390 `Done` action, the customer header's plain organisation line and in-bar `New request`, P-21's 560/36/19, the double `h1` in P-22 frames, and P-23's "Go to" copy. | In each case a document and the code already agree; the frame is the outlier.                                                                                                                                                                                                                   |

## 8. Constraints

- No schema, migration, RLS, grant or auth change. `db:gate` must be unchanged at the end.
- Later-slice chrome stays out: S-06 assignment, S-07 status and reopen, S-08 attachments, S-09 notifications, S-10 history, S-11 members and account.
- The Copy contract supersedes frame copy where they differ; a frame disagreeing with FLOWS is a `frame` finding.
- No test, assertion or gate is lowered to reach green ([CONSTRAINTS](../CONSTRAINTS.md)).
- Docs are not reformatted while being edited; Prettier is canonical.
- Read-only packages leave the tree clean: evidence lives in `/tmp/opencode/audit2/`, not in the repository.
- Each package reports its result; a package that finds nothing says so with its measurements.

## 9. Definition of done

1. A0–A3 each return a findings file with a class and severity per row, or an explicit empty result with the measurements that justify it.
2. A4's decisions table is owner-approved.
3. Fix packages land one green commit each on a non-slice-named branch; `pnpm run verify:full` and an unchanged `db:gate` at the end.
4. [PROGRESS](../PROGRESS.md) records the slice, the decisions and the accepted deviations; DESIGN, UI-REFERENCE or FLOWS are corrected wherever a decision changed them.
5. Every branch tip is fast-forwarded and pushed, local and remote, as the owner requires.

## 10. Non-goals

Canvas edits, hosted access, seed changes, porting unbuilt screens, the design-system page, 834, and any improvement the audit did not ask for.
