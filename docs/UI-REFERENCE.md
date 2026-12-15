# Tcktr — UI Reference (canvas → code)

The committed index from a screen to the Doop frame that draws it, plus the reading notes an implementing agent needs to port that screen without guessing. It is the handover layer between the canvas and the code, not a second design document.

## 1. Ownership

This file owns three things and nothing else:

1. **Which frame is the truth** for a screen, a state and a width.
2. **How the screen is put together** — the component order, the props actually used, and the measurements that are not visible in prose.
3. **What is code-time** — the behaviour, focus and announcement contract a still cannot hold.

It does not own routes, copy or state lists ([FLOWS](FLOWS.md) §5–§6), tokens, voice or component contracts ([DESIGN](DESIGN.md)), slice order ([ROADMAP](ROADMAP.md) §4), schema or policy ([SPEC](SPEC.md)), or file locations ([ARCHITECTURE](ARCHITECTURE.md)). Every sheet links rather than restates. This file is the committed owner of the screen ↔ frame mapping and of the frame ids in §6; build history is not repeated here. The procedure for turning a sheet into code — build order, primitive rules and Next.js structure — is [PORTING](PORTING.md).

**Screens.** There are nineteen: P-01 and P-06–P-23. P-02–P-05 were the register, verify-email and password-reset screens; they are retired, and [ADR 0014](adr/0014-google-only-sign-in.md) records why the numbering has a gap.

## 2. How to read a frame

The canvas is the only source of pixels. Nine rules keep a port faithful:

1. **Open before you write.** `get_frame_screenshot` for the visual, `get_frame` for the markup, `get_component` for a single primitive. Never port from this file alone — it names the frame, it does not contain it.
2. **Read structure and copy, never ship markup.** Frame HTML is a mock: prototype edges in `data-doop-*` attributes, placeholder content, and components inlined as `<doop-use>`. It shows what the screen looks like, not how the app is built.
3. **Component names here are design primitives, not code symbols.** `QueueRow` is a contract in DESIGN; the code component that satisfies it may be named differently. Ids shown in frame HTML (`c65wy6xj6p`) are canvas internals.
4. **Three width classes only:** 1440, 390, and 834 where a tablet genuinely breaks (P-10, P-13, P-17). Do not invent a breakpoint between them.
5. **A state without a frame is not missing.** Compose it from the family's reference frame plus the verbatim copy in FLOWS §6, which is complete for copy-only states. Never invent a layout, and never add a frame to "cover" it.
6. **Light is a token derivation.** Dark is the design. Five screens carry `data-doop-theme="light"` frames as proof of the derivation (P-01, P-08, P-09, P-13 and P-19); every other screen's light reading comes from the tokens, verified in the browser at port. The reading is chosen at P-19 and remembered in that browser.
7. **`ready_for_dev` means port it; `draft` does not.** Every screen frame below is approved. The few `draft` frames left are prototype surfaces (200–380 px overlays) and component mains; they are never screens.
8. **The code-time list is binding.** It names behaviour the frame cannot show — focus trapping, `aria-busy`, announcements, URL state, optimistic updates. Skipping an item is a defect, not a simplification.
9. **If a frame and a document disagree, stop and ask.** Do not pick silently. Copy lives in FLOWS, tokens and component rules in DESIGN, pixels on the canvas; a genuine conflict is a bug in one of the three.

## 3. Canvas map

Canvas `1Zrgvw7P9K`. Pages: **Atlas** (design system sheet), **Components** (58 primitives), **Staff**, **Customer**, **Auth & account**, **States**.

174 frames in total: 110 `ready_for_dev`, 63 `draft`, 1 `needs_review` (the `InlineNotice` component main). The approved frames are 108 screen frames plus the two `StateSurface` reference compositions; the draft frames are the four prototype overlays, 57 component mains, the Atlas sheet and the P-19 light composite. Frames are static documents; the prototype wiring between them is not a routing contract, and code routes come from FLOWS §4.

## 4. Shell geometry

Measured from the frames with `inspect_frame`. The values repeat across screens, so they are stated once here and only deltas appear in a sheet.

| Width class        | Chrome                                                        | Content                                   | Notes                                                                                                     |
| ------------------ | ------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1440 staff         | Header 56 full-bleed, fixed rail 200, main 1240               | 1176 inside main — 32 px gutters          | `h1` 22/30, 32 px below the header                                                                        |
| 1440 customer      | Header band 56 full-bleed; 880 inner column at x 280, no rail | 880 — one centred column                  | The band is full-bleed; only the inner column is inset                                                    |
| 1440 auth/account  | No chrome                                                     | 400 card (`AuthCard`) centred, top at 289 | P-19 and P-20 are the exceptions: `AuthShell` at 560 for account routes                                   |
| 1440 state surface | P-21 bare; P-22 and P-23 in the normal shell                  | 480 surface centred (`StateSurface`)      | `h1` 34/44 on the page-sized variant                                                                      |
| 834 tablet         | Header 56, fixed rail 200, main 634                           | 568 — 33 px gutters                       | P-10, P-13, P-17 only                                                                                     |
| 390 phone          | Header 56                                                     | 358 — 16 px gutters                       | Navigation and filters open as sheets; the account menu is an anchored popover; actions sit in a foot bar |

Tokens are not restated: colours, type, radii, spacing and row height come from [DESIGN](DESIGN.md) §Colors, §Typography, §Shapes and §Layout. A frame that uses a raw value instead of a variable is a defect in the frame, not licence to hard-code it.

Two mechanical rules hold across screens: rows are 56 px on lists and 64 px on the admin tables, and controls are 36 px visually but carry a 44 px target at coarse pointers — viewport width is not a proxy for touch. The staff rail is `SidebarNav` built from `SidebarNavItem`s.

## 5. Slice projection

[FLOWS §12](FLOWS.md#12-slice-mapping) owns the slice-to-screen mapping, and every sheet header also names its slices. A header's tags name every slice that touches the screen, which can be broader than the screens a slice delivers; where the two differ, FLOWS §12 is authoritative for delivery. This file does not repeat the table.

## 6. Screen sheets

Each sheet has the same shape: route and roles, the frame table, the composition, the geometry deltas, the 390 reflow, the code-time list, and what to read next. Frame ids are stable; the canvas is authoritative if a state was ever re-drawn.

### P-01 — Sign in

`/login` · all roles, before a role exists · primary action: continue with Google · slices S-00, S-02, S-12

**Frames.** Reference: `r47nZ5JGfl` (idle, 1440).

| State            | Width | Frame        |
| ---------------- | ----- | ------------ |
| idle (reference) | 1440  | `r47nZ5JGfl` |
| redirecting      | 1440  | `DEQaDBzyO6` |
| provider error   | 1440  | `gDr-OCUoKE` |
| light            | 1440  | `Ms72yDwHfv` |
| phone            | 390   | `yCrG28HXA0` |

**Composition.** `AuthShell` (background, the lockup as decorative art at 22 px, footer slot) → `AuthCard` holding the `h1`, the lead and one `GoogleButton` → an `InlineNotice` slot in the card body. The deletion-success notice from P-20 occupies that body slot; it is not a second screen.

**Geometry.** Card 400 wide at x 520, y 289, 390 tall; `h1` at y 314. No rail and no header: the card is the page.

**At 390.** The card fills the column at 358 with 16 px gutters; the button goes full width; the caption is trimmed to two lines.

**Code-time.** Redirecting keeps the single action in place, disabled, labelled "Redirecting to Google…" with the spinner and the cancel sentence beneath. Cancelling at the provider and a rate-limited wait are copy from FLOWS §6. The provider-error notice is `tone="error"` with the button as the retry. The session-expired notice and the deletion-success notice are state-driven, not routes. Success goes to P-07 when no organisation is known, otherwise the last-used landing; an invitation in progress returns to P-06. The skip link FLOWS §2.5 requires of every shell targets the card; there is no navigation before it.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-01 and §8.1; [DESIGN §Components](DESIGN.md#components) for `AuthShell`, `AuthCard`, `GoogleButton`, `InlineNotice`; [ADR 0014](adr/0014-google-only-sign-in.md).

### P-06 — Invitation acceptance

`/invite/[token]` · a verified account whose address matches the invitation · primary action: accept invitation · slice S-02

**Frames.** Reference: `bbyDFmfiXi` (valid, 1440).

| State             | Width | Frame        |
| ----------------- | ----- | ------------ |
| valid (reference) | 1440  | `bbyDFmfiXi` |
| expired           | 1440  | `B-KBcv7K_8` |
| wrong account     | 1440  | `ja1ZhsQE07` |
| accepting         | 1440  | `xOYBxeRJQD` |
| phone — valid     | 390   | `_l0C8LMPbD` |

**Composition.** `AuthShell` → `AuthCard` with the `h1`, the lead, `InviteDetails` (organisation, role, invited address), the accept `Button`, the `AccountLine` as a statement rather than a second exit, and a `QuietAction` for signing in or switching account.

**Geometry.** Card 400 at x 520, y 200, 524 tall — taller than P-01 because the facts panel is present. The action sits below the facts, and the account line below that.

**At 390.** The same card at 358; the facts stack one per line. Expired and wrong-account have no phone frame: their copy is the 1440 reading.

**Code-time.** Unauthenticated visitors are sent to P-01 with a return to this token. The role is shown before acceptance. Accepting disables the action as "Accepting invitation" with the spinner while the organisation, role and address stay readable. "Use a different account" stays active during accept — a deliberate exit if the request stalls. Success goes to P-09 for a customer or P-08 for staff and carries the one-time confirmation FLOWS requires on the destination. Address mismatch, revoked, already accepted and failure are copy rows.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-06 and §8.2; [DESIGN §Components](DESIGN.md#components) for `InviteDetails`, `AccountLine`; [ADR 0002](adr/0002-auth-session-and-mail.md).

### P-07 — Organisation selection and creation

`/organisations` · every authenticated person, membership optional · primary action: open or create an organisation · slices S-00, S-01, S-12

**Frames.** Reference: `I962RpqFcK` (many, 1440).

| State                         | Width | Frame        |
| ----------------------------- | ----- | ------------ |
| many (reference)              | 1440  | `I962RpqFcK` |
| no organisations              | 1440  | `lMESMZFfPk` |
| create dialog with validation | 1440  | `WsyNOikB5w` |
| phone — organisations         | 390   | `TCYoY2Iul4` |
| phone — create organisation   | 390   | `r_tPvJ-NzH` |

**Composition.** `AuthShell` → `AuthCard` → a list of `OrgPickerRow`, each passing its own monogram → the create `Button` → `AccountLine` with a `QuietAction` sign-out. Create is `Dialog` plus two `Input`s — name and a derived, editable slug — not a screen of its own.

**Geometry.** Card 400 at x 520, y 289, 342 tall for two organisations. The dialog is the 520 px `Dialog` panel, centred.

**At 390.** Card 358; rows stack; the dialog takes the phone form of `Dialog`.

**Code-time.** One organisation redirects straight through without flashing the picker. The slug is derived from the name and stays editable. A slug conflict validates on the field with `role="alert"`. The create dialog's primary was deliberately left unwired on the canvas so the validation frame does not demonstrate a success it cannot reach; submit is code-time. Creation failure is a notice with retry. A suspended membership is absent from the list, not disabled.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-07 and §8.1; [DESIGN §Components](DESIGN.md#components) for `OrgPickerRow`, `Dialog`, `Input`; [ADR 0005](adr/0005-membership-tenant-authorization.md).

### P-08 — Ticket list for staff

`/o/[orgSlug]/tickets` · owner, admin, agent · primary action: open ticket · slices S-00, S-01, S-04, S-06, S-12

**Frames.** Reference: `11uMTywrFM` (populated, 1440).

| State                         | Width | Frame        |
| ----------------------------- | ----- | ------------ |
| populated (reference)         | 1440  | `11uMTywrFM` |
| empty                         | 1440  | `t-WvAILKBo` |
| no matches                    | 1440  | `bIWNMUoUA1` |
| loading                       | 1440  | `D9g8IhNCA2` |
| light                         | 1440  | `qhppLJmBEk` |
| phone — queue (reference 390) | 390   | `Qbej-nlQ15` |
| phone — navigation            | 390   | `taTHH7cRMr` |
| phone — filters               | 390   | `RnzftEaUmx` |
| phone — empty                 | 390   | `fqkfli_0pt` |

**Composition.** `AppHeader` (staff variant, bell with unread count, account menu) → `PageHeader` with the queue title, the ticket count and the one primary action → a filter row of three `FilterSelect`s with `FilterOption` menus plus `SearchField` → rows of `QueueRow` → `Pagination`. The canvas rows are single anchors carrying six lanes — key, subject, status, priority, assignee and activity — in one row; the assignee lane renders the person's display name, or `Unassigned` when null. There is no column-header band.

**Geometry.** Shell: header 56, rail 200, main 1240, content 1176 (32 px gutters). `PageHeader` starts 32 px below the header; the filter row holds 36 px controls at y 199; the 56 px rows start at y 252; the foot band is 56 px, the range label at the left edge and the pager at the right.

**At 390.** The rail becomes the navigation sheet behind a menu button; the three filters collapse into one Filters button opening the filter sheet; rows become single-column with subject, status and time. Long subjects truncate at 261 px with the full subject in the accessible name — `inspect_frame` reports these as `clipped`; that is intended. The count moves under the title and the primary action goes full width.

**Code-time.** Search and filter state live in the URL and survive reload and back. The row list needs real semantics: the canvas has bare anchors with no list or table role, so code supplies the list/table model and its header. `Pagination` is a link with `aria-current` on the active page. Loading keeps the header, filter row and pager in place with skeleton rows, `aria-busy="true"` on the region and one polite announcement ([FLOWS §9](FLOWS.md#9-cross-screen-states)). Empty and no-matches differ only by whether a filter is active, and no-matches keeps the filters visible. Failure is the `EmptyState` failure variant plus a refetch indicator, not a new layout; stale counts is deferred to S-12. S-04 makes the search, filters and pager live: the desktop filters are native selects inside the toolbar's GET form, the phone sheet lists option links, and assignee names come from the organisation's active staff. The row grid carries all six lanes; the assignee lane is plain text, the member's display name or `Unassigned` when null. Activity times display as a relative label inside `<time datetime>` — `just now` under 60 s, minutes under 60 m, hours under 24 h, days under 30 d, then a day-level date such as `5 Dec 2026` — with the absolute value in the attribute and the label server-rendered. Code deviation: the page header carries the title and count, and the primary Invite a customer action is rendered in the empty state.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-08 and §9; [DESIGN §Components](DESIGN.md#components) for `QueueRow`, `FilterSelect`, `Pagination`, `SearchField`. Prototype: a row opens P-10; the phone close returns to P-08.

### P-09 — Ticket list for customers

`/o/[orgSlug]/tickets` · customer · primary action: open a request or start a new one · slices S-02, S-03, S-04, S-12

**Frames.** Reference: `VeOsyTwhjJ` (populated, 1440).

| State                 | Width | Frame        |
| --------------------- | ----- | ------------ |
| populated (reference) | 1440  | `VeOsyTwhjJ` |
| empty                 | 1440  | `qPTDJ-15L4` |
| no matches            | 1440  | `J4xsgM3z_F` |
| loading               | 1440  | `oSjx_ke6m8` |
| light                 | 1440  | `VSp5RW-H9Y` |
| phone — requests      | 390   | `YSqdo5UwXe` |
| phone — no matches    | 390   | `k5n4Mr1ubS` |

**Composition.** `CustomerHeader` (compact at 390) → `PageHeader` with the title, the count and New request → `SearchField` plus one `FilterSelect` → rows of `RequestRow` → `Pagination`.

**Geometry.** The centred 880 column: header inset to x 280 and 880 wide, content from y 175, the list 693 tall holding ten 56 px rows, the pager in the 56 px foot band. `h1` at y 89.

**At 390.** Rows stack to 72 px carrying subject, status and time; the frame shows six of ten with the pager pinned at the foot; controls are 44 px at coarse pointers. The typed search term survives the no-matches state, and Clear filters returns to the populated list.

**Code-time.** Only the row is navigable — never the row plus nested links. Search and filter live in the URL. Closed tickets stay listed. The list is the customer's own requests only; another person's ticket is P-21, not an error. Empty and no-matches differ by active filters, as P-08. Loading follows the same recipe. S-02 delivers the shell and the real list; S-03 makes New request and row open live; S-04 makes search, filter and pager live. Updated times display as a relative label inside `<time datetime>` — `just now` under 60 s, minutes under 60 m, hours under 24 h, days under 30 d, then a day-level date such as `5 Dec 2026` — with the absolute value in the attribute and the label server-rendered.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-09 and §8.4; [DESIGN §Components](DESIGN.md#components) for `RequestRow`, `CustomerHeader`. Prototype: a row opens P-11; New request opens P-12.

### P-10 — Ticket detail for staff

`/o/[orgSlug]/tickets/[ticketNumber]` · owner, admin, agent · primary action: reply or change status · slices S-05, S-06, S-07, S-08, S-09, S-10, S-12

**Frames.** Reference: `_0vKW-2yBQ` (in progress, 1440×960).

| State                   | Width     | Frame        |
| ----------------------- | --------- | ------------ |
| in progress (reference) | 1440×960  | `_0vKW-2yBQ` |
| closed                  | 1440×960  | `GNnx5lIp4g` |
| stale conflict          | 1440×1026 | `s8pPPRHbrE` |
| tablet — in progress    | 834       | `7CQRSyESyl` |
| tablet — ticket details | 834       | `gFM4NOvAfS` |
| phone — in progress     | 390       | `pgCS2A3RO7` |
| phone — closed          | 390       | `IMO1wvZXzC` |
| phone — ticket details  | 390       | `GwrT8TsZLY` |

**Composition.** `AppHeader` plus rail → `BackLink` → the ticket head with the subject as `h1` and a `StatusBadge` → the thread of `MessageEntry` → the composer (`Textarea`, Reply/Internal note tabs, Cancel and Send) → a right rail of six `RailSection`s carrying `PriorityLabel`, `PersonRow`, `HistoryRow` and `DetailChoice`. Phone and tablet reach the rail as a summary plus the `DetailSheet`: a right drawer at 834 and a full-screen panel at 390.

**Geometry.** Content 1176: a 68 px head band at y 88, then two columns — 872 for the thread and composer, 280 for the rail, 24 px apart, from y 180 to the foot. The thread is detached `MessageEntry` rows with 24 px gaps and no card, and the composer is the thread's footer rather than a separate card. Rail sections are 278 wide and pad 24. The phone and tablet summary is a 66 px full-bleed band with three fields. The frame is 960 tall, not 900, and the conflict frame is content-sized at 1026.

**At 390.** One column: `TicketSummary`, the thread, then a pinned composer; the rail becomes the summary plus a `Ticket details` full-screen panel. The phone in-progress frame carries a `QuietAction` to close the ticket, but the shipped phone close action renders only when the ticket is `resolved`; the closed frame drops the composer for a pinned notice that gains the reopen action the frame does not show.

**Code-time.** The composer tabs are one labelled tablist with arrow keys and one `aria-controls` panel per tab; on the canvas both tabs share a panel and the label stays "Reply". Enter submits the reply and Shift+Enter inserts a newline; the same keys work in both panels, Public reply and Internal note, and Enter sends only the active panel's draft. Enter is ignored while an IME composition is in progress and when Ctrl, Cmd or Alt is held, and Enter while a send is pending does nothing while the button reads "Sending reply". Enter with an empty or whitespace-only draft submits the form and shows the normal "Enter a reply." validation rather than doing nothing. Times display as a relative label inside `<time datetime>`, whose attribute carries the absolute value; the visible text is server-rendered with no client-only formatting, so there is no hydration mismatch. The conflict surface is a real 409: it keeps the person's draft or selection and offers a full reload; shipped copy never names who changed what. Ineligible members are not choices; a current ineligible assignee appears only as a disabled selected option. Drafts survive failure and session expiry. Attachment failure, waiting, resolved and closed are FLOWS copy states.

**S-05 delivery.** S-05 delivers the head, the thread with public replies and internal notes, the composer and four rail facts; its earlier disabled priority and status controls are superseded by the S-07 delivery below, and the attachments and history sections stay absent until S-08 and S-10. The composer's tablist and region label stays `Reply`, the textarea's accessible name is `Write a reply`, one `aria-controls` panel per tab, and the Cancel and Close ticket affordances follow the FLOWS copy contract. The back link restores the queue URL carried in `from`. Phone and tablet reach the rail as the summary plus the `Ticket details` panel: a right drawer at 834 and a full-screen panel at 390.

**S-06 delivery.** The Assignee control is live in the rail and the `Ticket details` sheet; assignment stays enabled on a closed ticket and never changes status. The Fact renders the `Assignee` caption once with id `${idPrefix}-assignee-label`; the native controlled `<select name="assigneeUserId">` uses `aria-labelledby` pointing at that id and `aria-describedby` only for the agent disabled reason at `${idPrefix}-assignee-reason`. Option values are `ASSIGNEE_UNASSIGNED` (`unassigned`) or a user id, never an empty string. Owners and admins get `Unassigned` plus active staff in `listAssignableStaff` order. Agents get `Unassigned` plus themselves on unassigned or self tickets; on a teammate's ticket they see a disabled select showing the current assignee with the agent reason. Pointer selection (`selectOption`/click) submits on change; keyboard navigation marks the select as navigating and commits on Enter or blur, so arrow keys can traverse without intermediate writes. While pending the select sets `aria-busy` and ignores changes without native `disabled` or focus loss; a conflict disables the select and moves focus to the `Review the latest` plain `<a>` full-document reload of the ticket URL preserving `from`. On any error the controlled select resets to the last server-accepted assignee so the same choice can be selected again; a session expiry renders the `Sign in` link to `/login?reason=session-expired&next=<current ticket URL>`; a staff-list failure disables the select and shows the staff-list notice without labelling the current assignee as ineligible. One persistent `sr-only` `<p role="status" aria-live="polite">` inside the control is not remounted on version changes so the success text survives revalidation; reply and assignment e2e locators are scoped to their own containers. The live select uses the enabled control treatment (`border-control`, `bg-card`, 36px desktop, 44px coarse, 2px focus ring); rail and sheet are separate mounted instances that converge from server props when `version` or the assignee changes, with local action state used only until props catch up; the sheet's form/version path is exercised at 390. P-13 remains S-11 and the prototype link is not wired.

**S-07 delivery.** Status and priority are live in the rail and the `Ticket details` sheet, and the phone close and closed-notice reopen actions are live; FLOWS P-10 Copy owns their labels, reasons, announcements and failure/conflict copy. The pure/live split mirrors `AssigneeControl`/`AssigneeControlLive`. `TicketDetailsBody`'s `Fact` owns `${idPrefix}-priority-label` and `${idPrefix}-status-label` once and renders labels only (no reason prop); the pure priority control renders the closed reason id `${idPrefix}-priority-reason` itself. Option values are enum values, never empty; Status offers the current status plus `nextStatusesForStaff(current)`; Priority offers all four priorities in `low, normal, high, urgent` order. Pure controls receive `options` and render notices from action state (`notice.title`, `notice.body` only when non-empty, link discriminant); only the priority-closed reason and link labels are hardcoded. Live wrappers compute options, success announcement labels from `QUEUE_STATUS`/`QUEUE_PRIORITY`, and the sign-in href. Pointer change submits on change; keyboard navigation commits on Enter or blur; a client guard never submits the last server-accepted value; Escape resets to the accepted value and clears navigating; pending uses `aria-busy` and ignores changes without native disable or focus loss; errors reset to the last server-accepted value for retry. Conflict disables and moves focus to the review-latest plain `<a>` full-document reload preserving `from`; the session link uses `/login?reason=session-expired&next=<current ticket URL>`. One persistent `sr-only` polite status inside `[data-status-control]`/`[data-priority-control]` is not remounted on version changes; a select-mediated success leaves focus on the select. Assignee-parity reconciliation is required in full: last-server adoption retains conflict and session notices until reload or sign-in, announcement version guards are suppressed while a notice shows, a DOM re-assert layout effect runs after React's form reset, the submit payload is built from state and hidden fields and never the DOM value, and the hidden `version` is always the ticket prop — a fast second change in that window may still conflict, which is accepted. Rail and sheet converge from server props when `version`, status or priority change; enabled styling matches the assignee control (36px desktop, 44px coarse, 2px focus ring); the sheet path is exercised at 390. Both page ternaries are removed: stable always-mounted client wrappers with an identical DOM root and slot path and no key by status or version own the notice, button and polite region (the polite region sits outside the conditional). Reopen and phone-close submit `field=status` with hidden `orgSlug`, `ticketId`, `version` and `status` matching the parser; notices render from action state inside the wrapper below the button; pending uses a submit guard and `aria-busy` without native disable (only a conflict-held action disables and moves focus to the review-latest link). Focus is consumed from a pending-success ref by an effect keyed on the prop flip after revalidation: reopen moves focus to the composer textarea `#reply-body-public`, phone-close to the closed-notice title with `tabIndex={-1}` and `outline-none`; select-mediated changes keep focus on the select. Phone close renders only when `resolved`; the phone block is full-width so notices are not squeezed. The closed notice preserves `data-staff-closed-notice`, `aria-labelledby="staff-closed-title"` and its panel classes; phone close keeps the existing `h-11` plus `QuietAction` styling; reopen is a primary `Button` with coarse `h-11`. Closing a ticket discards composer drafts (intended). The Status control on a `closed` ticket also offers `open`. The reply live form carries hidden `version` in both the main and expired branches and is wrapped in a geometry-neutral root `[data-reply-composer-live]` that contains both the persistent polite region and the form. On conflict the draft stays, the send action is held without changing its label, Enter-to-send is prevented or swallowed so the draft stays byte-identical, Cancel is disabled, and tabs and textarea stay live; the notice renders in the existing composer notice slot between panels and actions from action state title and body, with the review-latest link as a plain-anchor full-document reload preserving `from`, and focus moves to the link; no revalidation runs on error. The stale-conflict frame `s8pPPRHbrE` places its action on its own row below the last message; that own-row placement is a recorded deviation realized in this shipped composer notice slot below the panels, and the closed frames gain the reopen action the frames do not show.

**S-08 delivery.** `AttachmentField` is pure/live: the pure component renders the labelled file input (multiple, `accept` covering the allowed MIME types plus `.txt`/`.csv`/`.md` extensions, resets its value after selection, focus returns to it after row removal) and the row state with name, size and determinate progress; it never renders hidden inputs. Uploads use the authenticated standard Storage POST with the user session JWT (no signed upload URL; ADR-0021) and the same XHR progress, multipart/header shape and server verification. The live wrapper in `[data-reply-composer-live]` keeps independent attachment state per visibility (Public reply and Internal note), renders hidden `attachmentIds` outside the tabpanels for the active panel only and only for `Uploaded` rows, and clears the sent panel keyed on the action state's visibility so an internal file can never submit as public (or vice versa). Each composer attachment control shows the FLOWS limit line. Each upload row has a determinate progress bar (native `<progress>` or equivalent) with accessible name `Uploading {name}`, `aria-valuenow`/`aria-valuemax`/`aria-valuetext` and visible `{n}%` while uploading, clamped from `loaded/size`; the row stays uploading until verify returns. A per-row `busy` flag disables `Remove`/`Try again` during its async operation and guards re-entry, and submitting disables the field; `Remove`/`Try again` visible labels carry filename-scoped accessible names. Percentages are never live; the polite announcer uses the FLOWS `{name} uploaded` and terminal notice strings once per row. Deterministic rejections (`type`, `size`, `too-many`, `total-size`, `quota`, `signature`) show `Remove` only and clear any server id; transient upload/verify/network failures show `Remove` + `Try again`; a remove failure keeps an uploaded or rejected row's prior status and shows the FLOWS remove-failure notice, while a remove failure on an uploading row aborted by Remove becomes a retryable rejected row with the notice. Uploading/conflicting rows hold submit/send via `held = conflict || activePanelUploading`, fed to both the button and the Enter-to-send guard with `aria-describedby` pointing at the FLOWS held-send helper; rejected/failed rows never block submit, are excluded from batch count/total and hidden ids, and do not require removal before sending. Session expiry from an attachment action renders the composer notice slot with the FLOWS session notice and `Sign in` link (the existing `/login?reason=session-expired&next=<current ticket URL>` URL), not a dead-end row; the existing saved-draft surface then replaces the composer, and uploaded files are not shown after sign-in and must be re-added (pending rows are reaped), with no new expired-file copy. A send-time attachment rejection uses the existing validation notice with no field error and preserves the draft and uploaded rows; the user removes any offending row before retry. `MessageEntry` renders each message attachment as the filename and formatted size download link to `/api/attachments/{id}/download` with `aria-label` `Download {name} ({size})`, never a storage path; the download Route Handler returns a blank 404 for unauthorised hits (anti-oracle). Cancel aborts in-flight XHRs and awaits best-effort removal of the active panel's server rows before clearing that panel's draft and attachments.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-10, §8.3–§8.6; [DESIGN §Components](DESIGN.md#components) for `RailSection`, `MessageEntry`, `DetailSheet`, `TicketDetailsBody`. Prototype: the rail assignee link is not wired; P-13 remains S-11.

### P-11 — Ticket detail for customers

`/o/[orgSlug]/tickets/[ticketNumber]` · the ticket's own customer · primary action: reply · slices S-03, S-05, S-07, S-08, S-10, S-12

**Frames.** Reference: `2tINEa7nv-` (in progress, 1440).

| State                   | Width    | Frame        |
| ----------------------- | -------- | ------------ |
| in progress (reference) | 1440     | `2tINEa7nv-` |
| resolved                | 1440×940 | `wnP7cjbd0o` |
| closed                  | 1440     | `dv9ms5A6Di` |
| phone — ticket          | 390      | `c1B1sB3Cg2` |
| phone — resolved        | 390×920  | `qB5EzxvqtF` |

**Composition.** `CustomerHeader` → `BackLink` → `TicketHead` (subject as `h1`, status, key, dates) → the public thread only — detached `MessageEntry` rows with the 32px avatar and `AttachmentRow`, no card → `RequestComposer` pinned to the foot as a bare field under the `Reply` label.

**Geometry.** The 880 column: head 134 tall from y 89, thread 434, composer 186 at y 682 pinned to 868. Thread rows are detached with 24 px gaps and no card. Message text is set to a 660 px measure.

**At 390.** Head 188 tall, composer 204 pinned; the resolved warning sits above the composer; no horizontal scroll. Resolved is 940/920 because the standard height clips the transcript — content-sized, not a new layout.

**Code-time.** Internal notes and staff-only attachments must never reach the payload. Closed replaces the composer with a pinned notice in the frame's panel shape, carrying only the FLOWS two-line copy; the frame's `Start a new request` is a deliberate deviation and is not added, because it is new copy the FLOWS contract does not own and closed tickets are reopened by staff, not customers. Resolved shows the reopen warning before the composer and keeps reply enabled. Send failure keeps the draft. Only the customer's own ticket resolves; anything else is P-21. Enter submits the reply and Shift+Enter inserts a newline, the same contract as P-10, and Enter sends only the customer's own draft. Enter is ignored while an IME composition is in progress and when Ctrl, Cmd or Alt is held, and Enter while a send is pending does nothing while the button reads "Sending reply". Enter with an empty or whitespace-only draft submits the form and shows the normal "Enter a reply." validation rather than doing nothing. S-03 delivers the head, the public initial message and the closed notice with no composer, and leaves the composer present but disabled with its reason; S-05 makes reply live and owns the reply-driven reopen; S-07 adds the reply conflict surface and keeps customer reopen reply-only, with no explicit customer reopen action. Times display as a relative label inside `<time datetime>`, whose attribute carries the absolute value; the visible text is server-rendered with no client-only formatting, so there is no hydration mismatch.

**S-07 delivery.** The P-10 S-07 reply conflict mechanics apply to P-11 with a geometry-neutral root `[data-request-composer-live]`, which contains both the persistent polite region and the form, and both main and expired branches carry hidden `version`; FLOWS P-11 Copy owns the customer conflict strings. On conflict the draft stays byte-identical, the send action is held without changing its label, Enter-to-send is prevented or swallowed, Cancel is disabled, and tabs and textarea stay live; the notice renders in the existing composer notice slot between panels and actions from action state title and body, with the review-latest link as a plain-anchor full-document reload of the bare canonical ticket path, and focus moves to the link; no revalidation runs on error. P-11 has no explicit reopen action. The frame's own-row placement is a recorded deviation matching this shipped slot.

**S-08 delivery.** The reply composer uses the same `AttachmentField` pure/live contract and accessible progress, busy, held-submit and file-input mechanics as the P-10 S-08 delivery, with the control showing the FLOWS limit line; the pure field never renders hidden inputs, and the live wrapper renders active-panel `attachmentIds` outside the tabpanel only for `Uploaded` rows and clears them on `sent`. The customer-side list is public-only: internal notes and staff-only attachments never appear in P-11's payload or DOM. Public message attachment rows render the filename and formatted size as the `/api/attachments/{id}/download` link with `aria-label` `Download {name} ({size})`, never a storage path; the download Route Handler returns a blank 404 for unauthorised hits (anti-oracle), including an internal-note attachment or another ticket's attachment. Deterministic and transient rejection rows, terminal notices, the polite announcer (FLOWS `{name} uploaded`, never percentages) and the send-time validation notice follow the FLOWS P-11 copy and the P-10 mechanics. On session expiry the existing saved-draft surface replaces the composer; uploaded files are not shown after sign-in and must be re-added (pending rows are reaped), with no new expired-file copy.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-11 and §8.4; [DESIGN §Components](DESIGN.md#components) for `TicketHead`, `RequestComposer`. Prototype: back to P-09; closed returns to the list.

### P-12 — Create ticket

`/o/[orgSlug]/tickets/new` · customer · primary action: submit request · slices S-03, S-08, S-12

**Frames.** Reference: `kHNOvNjc4m` (idle, 1440).

| State               | Width     | Frame        |
| ------------------- | --------- | ------------ |
| idle (reference)    | 1440      | `kHNOvNjc4m` |
| errors              | 1440×1102 | `qxCAFAJKFn` |
| uploading           | 1440      | `DvKcGNgwNU` |
| phone — new request | 390       | `pvqNd-vGWy` |

**Composition.** `CustomerHeader` → `BackLink` → `RequestHead` (`h1` plus the attachment limits) → the form: `Input` subject, `Textarea` description, `AttachmentField`, Cancel and Submit.

**Geometry.** The 880 form from y 231, 637 tall at rest. The errors frame is content-sized at 1102: the summary sits above the fields with 24 px between links.

**At 390.** One column, form 590 tall from y 254, with a pinned foot bar and 44 px actions. The validation state is not drawn at 390; its copy is the 1440 reading.

**Code-time.** Limits are stated before upload and enforced again on submit. Uploading uses `AttachmentField` `state="uploading"` with per-file progress and the running total; the canvas shows the fields' placeholders because `Input` and `Textarea` have no value prop, and code renders the typed draft. Validation uses `aria-invalid` and `aria-describedby` with an error summary linking each field. Submit is guarded against a double submit. S-03 delivers subject, description, submit and the error summary; S-08 makes attachments live. Rejected file, total exceeded, quota exhausted and duplicate are FLOWS copy states.

**S-08 delivery.** Limits are shown once via `RequestHead`; `AttachmentField` receives `showLimits={false}` so they are not repeated in the control (the P-10/P-11 composer controls show them). The control and rows use the same `AttachmentField` pure/live contract and accessible mechanics as the P-10 S-08 delivery: labelled file input, multiple, `accept` covering the allowed MIME types plus `.txt`/`.csv`/`.md` extensions, reset after selection, focus back to the input after row removal, per-row busy flag, determinate progress bar with accessible name `Uploading {name}`, `aria-valuenow`/`aria-valuemax`/`aria-valuetext` and visible `{n}%` clamped from `loaded/size`, row uploading until verify returns, deterministic rejections (`type`, `size`, `too-many`, `total-size`, `quota`, `signature`) showing `Remove` only and clearing any server id, transient failures showing `Remove` + `Try again`, remove failure keeping an uploaded/rejected row's prior status (an uploading row aborted by Remove becomes retryable rejected) with the FLOWS notice, the FLOWS `{name} uploaded`/terminal-notice polite announcer, and no percentage announcements. The pure field never renders hidden inputs; the form renders hidden `attachmentIds` only for `Uploaded` rows. Submit is held while uploading via the shared `held = conflict || activePanelUploading` expression (no conflict surface on P-12), fed to the submit button with `aria-describedby` pointing at the FLOWS held-send helper (P-12 relies on the disabled submit; the P-10/P-11 composers also feed `held` to their Enter-to-send guard); rejected/failed rows never block submit, are excluded from batch count/total and hidden ids, and do not require removal before sending. Cancel is the existing link to P-09, not a new dialog: files are abandoned and lazily reaped at the next upload intent. On action error the typed values and uploaded rows stay; session expiry keeps the existing saved-draft surface (uploaded files must be re-added after sign-in; pending rows are reaped) and no new expired-file copy. A send-time attachment rejection uses the existing summary with no field error and preserves the draft and uploaded rows; the user removes any offending row before retry.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-12 and §8.5; [DESIGN §Components](DESIGN.md#components) for `AttachmentField`, `RequestHead`.

### P-13 — Members

`/o/[orgSlug]/members` · owner and admin write, agent read · primary action: invite or manage a member · slices S-11, S-12

**Frames.** Reference: `cQjT4LO0ye` (many, 1440).

| State                    | Width | Frame        |
| ------------------------ | ----- | ------------ |
| many (reference)         | 1440  | `cQjT4LO0ye` |
| owner only               | 1440  | `I1qgt7Y_7q` |
| filtered empty           | 1440  | `6yqasVcw-Q` |
| agent                    | 1440  | `LYEoVuB-XH` |
| role change              | 1440  | `aePsoTnG8N` |
| role changed             | 1440  | `qZ9mKB_71_` |
| remove                   | 1440  | `EHIT4945LH` |
| removed                  | 1440  | `wsgkCZVzga` |
| loading                  | 1440  | `vGPzoZm8Ns` |
| light                    | 1440  | `jKgTrUTI7Y` |
| tablet                   | 834   | `EoqaKPD2cr` |
| phone                    | 390   | `eltPtHrDSz` |
| menu overlay (prototype) | 200   | `Br69VYE1ou` |

**Composition.** `AppHeader` plus rail → `PageHeader` with the title, the count and Invite member → `SearchField` plus a role `FilterSelect` → a six-column grid of `MemberRow` → a `RowMenu` trigger per row → `Pagination`; `AlertDialog` for role change and removal, and the post-action frames carry an `InlineNotice` success.

**Geometry.** Content 1176: the `h1` at y 88 with the count beside it, the search and role filter above the table, then the 609 px table from y 218 holding eight of ten 64 px rows; the pager is 156 wide at y 781. The owner row has no action cell and explains the protection instead.

**At 390.** Stacked records with a hidden label per cell, four of ten rows, pager at the foot; the row menu opens as a sheet. The 200 px overlay is a prototype surface, not a screen.

**Code-time.** Role change and removal are `alertdialog`s naming the consequence — removal states that the person loses access and their history stays. Customers are a separate population: removing and re-inviting, never a role change. Agents see the list with no actions. Success announces `role="status"`. Loading follows the shared recipe. The member link from P-10 arrives with S-11, not S-06.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-13 and §8.6; [DESIGN §Components](DESIGN.md#components) for `MemberRow`, `AlertDialog`, `RowMenu`, `Pagination`; [SPEC](SPEC.md) membership rules.

### P-14 — Invitations

`/o/[orgSlug]/invitations` · owner and admin · primary action: create an invitation · slice S-02

**Frames.** Reference: `Rxlauo7Qng` (pending, 1440).

| State                    | Width   | Frame        |
| ------------------------ | ------- | ------------ |
| pending (reference)      | 1440    | `Rxlauo7Qng` |
| none pending             | 1440    | `doMb8v6WYL` |
| link shown once          | 1440    | `sS4xY9NvzV` |
| revoke confirmation      | 1440    | `pF-fsHl11D` |
| revoked                  | 1440    | `wbp828Z9ns` |
| phone — pending          | 390×978 | `7kRKfdX6p3` |
| phone — link shown once  | 390×993 | `gdIiVt_mEZ` |
| menu overlay (prototype) | 200     | `2C7bu2M_oU` |

**Composition.** `PageHeader` with the title and the count → a `SettingsSection` create form (address `Input` plus role `Select`) whose footer holds Create invitation → the list of `InvitationRow` → `CopyField` for the one-time link → a `RowMenu` per row.

**Geometry.** Two blocks in the 1176 content: the create section 720 wide by 379 tall at y 174, then the full-width list 1176 by 234 from y 577.

**At 390.** Both blocks go full width; stacked invitation rows are 130 px each because of the year-long date, which is why the two phone frames are 978 and 993 tall rather than 844 — nothing is clipped.

**Code-time.** The link is shown once and never recovered; resending replaces it. `CopyField` has a `copied` prop but no drawn state, so the copied confirmation and its announcement are code-time. The menu follows status — pending Resend and Revoke, expired Resend, revoked nothing — and no status offers Copy link. Revoke is an `alertdialog`. Duplicate address offers resend instead of a second invitation. Resend, invalid address and failure are copy rows. S-02 renders Revoke disabled; Complete v1 makes the alertdialog live. The row menu is 224 wide with 36px items at fine pointers and 44px at coarse; the 200px menu overlay on the canvas is a prototype surface, not a screen. The role field defaults to Customer, the least-privilege choice; no document fixes a default.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-14 and §8.2; [DESIGN §Components](DESIGN.md#components) for `InvitationRow`, `CopyField`, `SettingsSection`, `RowMenu`.

### P-15 — Organisation settings

`/o/[orgSlug]/settings` · owner and admin · primary action: save settings · slice S-01

**Frames.** Reference: `9Mj8nvgSsQ` (editable, 1440).

| State                | Width | Frame        |
| -------------------- | ----- | ------------ |
| editable (reference) | 1440  | `9Mj8nvgSsQ` |
| saved                | 1440  | `Cx3mdpUaPC` |
| validation           | 1440  | `W14-AE_ycE` |
| slug change          | 1440  | `Ro1dsMJ_UV` |
| phone — editable     | 390   | `dWtDepAnSP` |

**Composition.** `PageHeader` → `SettingsSection` for identity: name and address (`Input`s) with hint, Save and Discard; a `AlertDialog` for a slug change.

**Geometry.** Sections are 720 wide, left-aligned inside the 1176 content — not centred — at y 150 and y 581. Section `h2`s at y 175 and y 606.

**At 390.** Full width, with Discard restored below the primary and a sticky foot. The frame stays 844 tall.

**Code-time.** Save and Discard stay inert until a field differs from the saved values. A slug change is the plain confirmation tier and names the redirect consequence. Validation reuses P-12's error-summary pattern; the saved state is an `InlineNotice` success announcing `role="status"`. Permission denied is P-23. There is no empty state and no deletion, billing or ownership control.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-15; [DESIGN §Components](DESIGN.md#components) for `SettingsSection`, `AlertDialog`, `Input`.

### P-16 — Dashboard

`/o/[orgSlug]` · owner, admin, agent · primary action: open a filtered queue · slices S-12

**Frames.** Reference: `Yd-xfgFrpg` (populated, 1440×1454).

| State                 | Width     | Frame        |
| --------------------- | --------- | ------------ |
| populated (reference) | 1440×1454 | `Yd-xfgFrpg` |
| zero tickets          | 1440      | `IGYE5AHviU` |
| stale counts          | 1440×1540 | `2Ie7l39fXS` |
| phone                 | 390×1630  | `fCPcNtuAnY` |

**Composition.** `AppHeader` plus rail → `PageHeader` with the queue total → a grid of `StatCard`s (status, priority and assignee counts) → two queue panels of `QueueRow`s, each with a View queue action.

**Geometry.** Counts panel 1176 by 532 at y 174, queue panels 1176 by 684 from y 738. Both desktop frames and the phone frame are content-sized because eleven counts plus two queue panels do not fit the standard heights.

**At 390.** Counts stack; each queue previews three rows and View queue opens the phone queue; the menu button opens the phone navigation.

**Code-time.** Counts reconcile with the queue — 38 tickets over the status and priority breakdowns, four unassigned — and the staff label is "Waiting for customer". Each `StatCard` link carries the filter query; the exact query keys are code-time while the semantic filter is fixed. Stale counts is a refetch indicator on the same layout. First load uses the shared loading recipe; zero tickets keeps both panels with empty copy.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-16; [DESIGN §Components](DESIGN.md#components) for `StatCard`, `QueueRow`.

### P-17 — Audit log

`/o/[orgSlug]/audit` · owner and admin · primary action: filter the record · slices S-10, S-12

**Frames.** Reference: `wj8cuSbbg_` (populated, 1440).

| State                  | Width | Frame        |
| ---------------------- | ----- | ------------ |
| populated (reference)  | 1440  | `wj8cuSbbg_` |
| empty                  | 1440  | `uY5csARVR1` |
| filtered empty         | 1440  | `ficntPfEQS` |
| tablet                 | 834   | `RqqY5qlnSj` |
| phone                  | 390   | `4QMBH93GUz` |
| phone — filtered empty | 390   | `ofjWN8HyD8` |

**Composition.** `PageHeader` → one preset `FilterSelect` (last 24 hours, 7 days, 30 days, all time) → eight `AuditRow`s in a table → `Pagination`.

**Geometry.** The 609 px table from y 218 holds eight 64 px rows; pager 196 wide at y 781. Tablet shows six rows, phone four.

**At 390.** Rows stack inside a `role="table"` with a hidden caption and a rowgroup rather than orphaned rows.

**Code-time.** `role="table"` wraps the rowgroups only; the pager sits outside it. Times are `<time datetime>`. The filter is a preset select, kept in the URL, not a range picker. Page two, first load and failure are copy rows — no page-two frame exists. Actor and target link to P-13 or P-14 at the same width class.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-17; [DESIGN §Components](DESIGN.md#components) for `AuditRow`, `Pagination`, `FilterSelect`; [ADR 0007](adr/0007-privileged-operations-and-audit.md).

### P-18 — Notifications panel

No route; a panel opened from the bell on every authenticated screen · all members · primary action: open an alert or mark all read · slice S-09

**Frames.** Reference: `n_8XDCnDPZ` (staff unread, 1440).

| State                     | Width | Frame        |
| ------------------------- | ----- | ------------ |
| staff unread (reference)  | 1440  | `n_8XDCnDPZ` |
| customer unread           | 1440  | `6CKR2t7ZuA` |
| empty                     | 1440  | `vqwqCL-Reg` |
| failure                   | 1440  | `SPxmYqjM8J` |
| phone — sheet             | 390   | `4Vf8beCl-d` |
| panel overlay (prototype) | 380   | `loKpdUfrOn` |
| panel overlay (prototype) | 380   | `KVFV1R2at1` |

The two overlays are prototype surfaces, not screens; they exist so the bell can open a 380 px fragment in the prototype. The panels on the composites are the drawn truth.

**Composition.** `AppHeader` bell (badge plus accessible name) → `NotificationPanel` 380 wide anchored under the bell → `NotificationItem` rows → Mark all read as a `QuietAction`.

**Geometry.** Panel 380 by 327 at x 1028, y 64 — eight pixels below the header's bottom edge, right-aligned to the content. Rows are inset so focus rings are not clipped. The empty panel is shorter; the phone sheet is full height.

**At 390.** The panel becomes a full-height sheet at 390 by 844. No phone overlay frame is used.

**Code-time.** The panel is a dialog-style popover: focus moves in, is trapped, Escape closes it, and focus returns to the bell. The accessible name carries the count — "Notifications, 3 unread" — and the empty state reads "Notifications, no unread alerts". Mark all read stays available while unread exist. Alert rows go to P-10 for staff and P-11 for customers by role. Alerts for a lost organisation disappear. Live arrival is announced politely. Failure is an `InlineNotice` inside the panel with retry. Read and live-arrival states are copy rows.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-18 and §5.1; [DESIGN §Components](DESIGN.md#components) for `NotificationPanel`, `NotificationItem`; [ADR 0009](adr/0009-notification-delivery.md).

### P-19 — Profile and account

`/account` · every authenticated person, membership optional · primary action: save the profile or sign out · slices S-11, S-12

**Frames.** Reference: `mZptYafNkN` (memberships, 1440×1754).

| State                   | Width     | Frame        |
| ----------------------- | --------- | ------------ |
| memberships (reference) | 1440×1754 | `mZptYafNkN` |
| saved                   | 1440×1847 | `k5w0xxxA-b` |
| validation              | 1440×1782 | `KV_dk80l3f` |
| owner blocked           | 1440×1666 | `ckzdFyqIbO` |
| no memberships          | 1440×1640 | `KCyDP5D783` |
| phone                   | 390×1990  | `_bRzxq1g0d` |
| light                   | 1440×1754 | `JTtx0RrPF6` |

**Composition.** `AuthShell` at 560 (its `state` width, not the 400 card) → the `h1` landing → four `SettingsSection`s: profile (`AvatarField`, name, email), appearance (`ThemeToggle`), organisations (`MembershipRow` list), and account (sign out and delete account) → `InlineNotice` for the saved state.

**Geometry.** One 560 px column at x 440 — no rail and no organisation chrome, because the route is account-scoped. Sections 560 wide at y 235, 730, 972 and 1335; every height is content-sized.

**At 390.** 358 wide, sections stack, membership rows become stacked records whose Role and Status cells carry hidden labels; 1990 tall.

**Code-time.** Avatar upload and removal; Remove is gated on a non-empty photo and stays out of the keyboard order. The reading is a two-option radiogroup: arrow keys move selection, the choice is written to browser storage and applied as `light` on `<html>` before first paint (a cookie read in the server render or a blocking head script, never a post-hydration effect), and there is no Save and no operating-system preference. The implementation follows shadcn's [Next.js dark-mode guide](https://ui.shadcn.com/docs/dark-mode/next.md): `next-themes` on the class strategy with `defaultTheme="dark"` and no `enableSystem`, so the class is still applied before first paint and never from the operating system. Saved announces `role="status"`. Validation follows P-12. The owner block names each organisation that blocks deletion. No memberships links to P-07. Delete account goes to P-20, and for an active owner it is blocked here. Sign-out has no confirmation and returns to P-01. Avatar failure and sign-out are copy rows.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-19; [DESIGN §Components](DESIGN.md#components) for `AvatarField`, `MembershipRow`, `AuthShell`; [ADR 0006](adr/0006-derived-record-visibility.md).

### P-20 — Account deletion

`/account/delete` · every authenticated person except an active owner · primary action: delete account · slice S-11

**Frames.** Reference: `PPtaj8RjBC` (warning, 1440).

| State                         | Width | Frame        |
| ----------------------------- | ----- | ------------ |
| warning (reference)           | 1440  | `PPtaj8RjBC` |
| incomplete typed confirmation | 1440  | `hbf8CtGnF1` |
| owner blocked                 | 1440  | `JpvbCDQQf8` |
| submitting                    | 1440  | `r19MyGkaH6` |
| phone — warning               | 390   | `ac04armPyA` |

**Composition.** `AuthShell` at 560. The deletion dialog is the route's content, not a scrimmed overlay: title, consequence, the account's own address as the confirmation string, an `Input`, and a destructive Delete with Cancel.

**Geometry.** The panel is the 560 px account column; the page is 900 tall and the dialog is centred in it.

**At 390.** 844 tall; the panel fills the column with 16 px gutters.

**Code-time.** Delete enables only when the typed string equals the account's address exactly. The owner block names the organisations that must be transferred or handed over first. Submitting drops the editable field, keeps the confirmed address as plain text and shows "Deleting account" with "This cannot be undone." Failure keeps the person on the page with retry. Success signs out and lands on P-01 with the "Account deleted" notice. There is no undo.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-20 and §8.7; [DESIGN §Components](DESIGN.md#components) for `Dialog`, `Input`; [ADR 0007](adr/0007-privileged-operations-and-audit.md).

### P-21 — Not found and no access

In place; no route of its own · every person · primary action: return to their own landing · slices S-00, S-01, S-11, S-12

**Frames.** Reference: `wYMT5ru2Cz` (unknown route, 1440). P-21, P-22 and P-23 are one family built from `StateSurface`; read this sheet once.

| State                     | Width | Frame        |
| ------------------------- | ----- | ------------ |
| unknown route (reference) | 1440  | `wYMT5ru2Cz` |
| no membership             | 1440  | `RQn38AuaSy` |
| another customer's ticket | 1440  | `veZSCRfTcx` |
| phone                     | 390   | `VFcVMaAdjN` |

**Composition.** `StateSurface` at page size, **bare** — no shell, because no membership means no organisation chrome. It sits in the auth composition.

**Geometry.** A 480 px surface centred; the `h1` is 34/44 at x 510, y 392.

**At 390.** The same surface at 358 with 16 px gutters.

**Code-time.** Unknown route, unknown slug, no membership, a suspended or removed membership and another customer's ticket all return this one surface with the same status — the interface never confirms that a resource exists. Exits go to P-07, or P-09 for a customer with a membership elsewhere. Do not add a 404-versus-403 distinction.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-21 and §3; [DESIGN §Components](DESIGN.md#components) for `StateSurface`; [SPEC](SPEC.md) visibility rules.

### P-22 — Error and session expired

In place · everyone · primary action: sign in or retry · slices S-00, S-03, S-12

**Frames.** Reference: `Y2UqjN-FYb` (request failure, 1440).

| State                                          | Width   | Frame        |
| ---------------------------------------------- | ------- | ------------ |
| request failure, filters preserved (reference) | 1440    | `Y2UqjN-FYb` |
| session expired mid-action, draft preserved    | 1440    | `osXnE37bn1` |
| phone — session expired                        | 390×920 | `Z9p2Uhylvx` |

**Composition.** The normal shell with the failed region replaced by `StateSurface` at inline size. Session expiry shows the preserved draft as a read-only "Saved reply" card instead of a composer holding text, because the session that would send it is gone.

**Geometry.** The shell is unchanged; the state block is centred in the panel. The state's title is demoted to `role="heading" aria-level="2"` so the page keeps its own `h1`.

**At 390.** 920 tall: the last message above the state block plus the saved-reply card clips at 844. P-11 phone resolved is the precedent.

**Code-time.** Retry stays on the frame and re-issues the request; sign-in goes to P-01 with a return to the same URL. The draft is read-only until the session returns. Filters, query and scroll position survive the failure. Repeated failure, the support path and action-already-completed are copy rows. The root crash boundary is not this screen.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-22 and §9; [DESIGN §Components](DESIGN.md#components) for `StateSurface`, `InlineNotice`.

### P-23 — Access denied for role

In place · any member inside an organisation · primary action: go to an allowed screen · slices S-01, S-02, S-11, S-12

**Frames.** Reference: `PjDahsqRkC` (agent on an admin route, 1440). That frame carries the audit-log variant; the settings copy for this screen comes from [FLOWS §6](FLOWS.md#6-screen-detail) P-23, not from the frame.

| State                               | Width | Frame        |
| ----------------------------------- | ----- | ------------ |
| agent on an admin route (reference) | 1440  | `PjDahsqRkC` |
| customer on a staff route           | 1440  | `JrwhYgJsjO` |
| phone                               | 390   | `IitS63ppBE` |

**Composition.** Rendered **in shell**: the staff rail for the agent case, the customer header for the customer case, so the person's own destinations stay reachable. `StateSurface` at inline size inside the panel.

**Geometry.** As the shell: 56 px header, 200 px rail, 1176 content, state block centred in the panel.

**At 390.** No rail; the customer header; the exit returns to requests.

**Code-time.** The role check happens before the forbidden screen renders, not after a fetch fails. The exit goes to the queue for staff and to requests for customers. An admin attempting an owner-only action is a copy row, not a frame. A suspended or removed membership gets P-21, never P-23.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-23 and §3; [DESIGN §Components](DESIGN.md#components) for `StateSurface`.
