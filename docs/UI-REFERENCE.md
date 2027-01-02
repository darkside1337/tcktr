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

Canvas `1Zrgvw7P9K`. Pages: **Atlas** (design system sheet), **Components** (58 primitives), **Staff**, **Customer**, **Auth & account**, **States**, and **Showcase** (`BM4AUvVr-U`).

The **Showcase** page is the portfolio-tour sheet, not one of the nineteen product screens: it holds canonical frames `SH-01`–`SH-07` plus state frames `SH-01s1`–`s3`, `SH-02s1`–`s3`, `SH-03r` and `SH-07r`, and the twelve draft tour-refinement frames `TR-01`–`TR-12`, mapped in the [Showcase sheet](#showcase--portfolio-tour-doop-page-bm4auvvru).

186 frames in total: 110 `ready_for_dev`, 75 `draft`, 1 `needs_review` (the `InlineNotice` component main). The approved frames are 108 screen frames plus the two `StateSurface` reference compositions; the draft frames are the four prototype overlays, 57 component mains, the Atlas sheet, the P-19 light composite and the twelve tour-refinement frames `TR-01`–`TR-12`. Frames are static documents; the prototype wiring between them is not a routing contract, and code routes come from FLOWS §4.

## 4. Shell geometry

Measured from the frames with `inspect_frame`. The values repeat across screens, so they are stated once here and only deltas appear in a sheet.

| Width class        | Chrome                                                        | Content                                   | Notes                                                                                                     |
| ------------------ | ------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1440 staff         | Header 56 full-bleed, fixed rail 200, main 1240               | 1176 inside main — 32 px gutters          | `h1` 22/30, 32 px below the header                                                                        |
| 1440 customer      | Header band 56 full-bleed; 880 inner column at x 280, no rail | 880 — one centred column                  | The band is full-bleed; only the inner column is inset                                                    |
| 1440 auth/account  | No chrome                                                     | 400 card (`AuthCard`) centred, top at 289 | P-19 and P-20 are the exceptions: `AuthShell` at 560 for account routes                                   |
| 1440 state surface | P-21 bare; P-22 and P-23 in the normal shell                  | 480 surface centred (`StateSurface`)      | `h1` 36/44 on the page-sized variant                                                                      |
| 834 tablet         | Header 56, fixed rail 200, main 634                           | 570 — 32 px gutters                       | P-10, P-13, P-17 only                                                                                     |
| 390 phone          | Header 56                                                     | 358 — 16 px gutters                       | Navigation and filters open as sheets; the account menu is an anchored popover; actions sit in a foot bar |

Tokens are not restated: colours, type, radii, spacing and row height come from [DESIGN](DESIGN.md) §Colors, §Typography, §Shapes and §Layout. A frame that uses a raw value instead of a variable is a defect in the frame, not licence to hard-code it.

Two mechanical rules hold across screens: rows are 56 px on lists and 64 px on the admin tables, and controls are 36 px visually but carry a 44 px target at coarse pointers — viewport width is not a proxy for touch. The staff rail is `SidebarNav` built from `SidebarNavItem`s.

## 5. Slice projection

[FLOWS §12](FLOWS.md#12-slice-mapping) owns the slice-to-screen mapping, and every sheet header also names its slices. A header's tags name every slice that touches the screen, which can be broader than the screens a slice delivers; where the two differ, FLOWS §12 is authoritative for delivery. This file does not repeat the table.

## 6. Screen sheets

Each sheet has the same shape: route and roles, the frame table, the composition, the geometry deltas, the 390 reflow, the code-time list, and what to read next. Frame ids are stable; the canvas is authoritative if a state was ever re-drawn.

### P-01 — Sign in

`/login` · all roles, before a role exists · primary action: continue with Google · slices S-00, S-02, S-12

**Frames.** Reference: `r47nZ5JGfl` (deletion-success notice, 1440; the canvas frame contains the Account deleted notice rather than the idle card).

| State                        | Width | Frame        |
| ---------------------------- | ----- | ------------ |
| deletion-success (reference) | 1440  | `r47nZ5JGfl` |
| redirecting                  | 1440  | `DEQaDBzyO6` |
| provider error               | 1440  | `gDr-OCUoKE` |
| light                        | 1440  | `Ms72yDwHfv` |
| phone — idle                 | 390   | `yCrG28HXA0` |

**Composition.** `AuthShell` (background, the lockup as decorative art at 22 px, footer slot) → `AuthCard` holding the `h1`, the lead and one `GoogleButton` → an `InlineNotice` slot in the card body. The deletion-success notice from P-20 occupies that body slot; it is not a second screen. When Arabic is enabled the `AuthShell` actions slot (top inline-end) carries the `LocaleSwitcher`; it is absent when `I18N_ARABIC_ENABLED` is off.

**Geometry.** The deletion-success card is 400 wide at x 520, y 289, 390 tall; `h1` at y 314. The idle 1440 card is 400 wide at x 520, y 362, 245 tall; the phone idle frame `yCrG28HXA0` gives the 390 idle composition. No rail and no header: the card is the page.

**At 390.** The card fills the column at 358 with 16 px gutters; the button goes full width; the caption is trimmed to two lines.

**Code-time.** Redirecting keeps the single action in place, disabled, labelled "Redirecting to Google…" with the spinner and the cancel sentence beneath. Cancelling at the provider and a rate-limited wait are copy from FLOWS §6. The provider-error notice is `tone="error"` with the button as the retry. The session-expired notice and the deletion-success notice are state-driven, not routes; `/login?reason=account-deleted` renders the deletion-success notice in the existing notice slot with the copy from FLOWS. Success goes to P-07 when no organisation is known, otherwise the last-used landing; an invitation in progress returns to P-06. The skip link FLOWS §2.5 requires of every shell targets the card; there is no navigation before it. S-12 adds the five-flow accessibility gate (`tests/e2e/accessibility.spec.ts`): the sign-in flow scans this screen at 1440 and 390, including the idle, session-expired and provider-error notices, and includes a light reading. The language switcher (i18n Phase 4) is a two-option native radio group in the shell's actions slot, labelled `Language`/`اللغة`, with endonym options English (`lang="en"`) and العربية (`lang="ar"`); choosing one sets the `tcktr_locale` cookie and reloads the current URL, so `reason` and `next` survive (the action never redirects and never reads `next`).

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

**Code-time.** One organisation redirects straight through without flashing the picker, unless `?create=1` opens the create dialog (the shared account menu's `Create organisation` entry links there) so a second organisation can be created. The slug is derived from the name and stays editable. A slug conflict validates on the field with `role="alert"`. The create dialog's primary was deliberately left unwired on the canvas so the validation frame does not demonstrate a success it cannot reach; submit is code-time. Creation failure is a notice with retry. A suspended membership is absent from the list, not disabled. Opening an organisation goes to `/o/[slug]` (P-16) for staff and `/o/[slug]/tickets` (P-09) for customers; creating goes to the new organisation's empty P-08 queue.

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

**Code-time.** Search and filter state live in the URL and survive reload and back. The row list needs real semantics: the canvas has bare anchors with no list or table role, so code supplies the list/table model and its header. `Pagination` is a link with `aria-current` on the active page. Loading keeps the header, filter row and pager in place with skeleton rows, `aria-busy="true"` on the region and one polite announcement ([FLOWS §9](FLOWS.md#9-cross-screen-states)). Empty and no-matches differ only by whether a filter is active, and no-matches keeps the filters visible. Failure is the `EmptyState` failure variant plus a refetch indicator, not a new layout; stale counts uses the P-16 freshness notice and mechanics (see P-16). S-04 makes the search, filters and pager live: the desktop filters are native selects inside the toolbar's GET form, the phone sheet lists option links, and assignee names come from the organisation's active staff. The row grid carries all six lanes; the assignee lane is plain text, the member's display name or `Unassigned` when null. Activity times display as a relative label inside `<time datetime>` — `just now` under 60 s, minutes under 60 m, hours under 24 h, days under 30 d, then a day-level date such as `5 Dec 2026` — with the absolute value in the attribute and the label server-rendered. Code deviation: the page header carries the title and count, and the primary Invite a customer action is rendered in the empty state. S-12 adds the accessibility gate (`tests/e2e/accessibility.spec.ts`): the ticket list and filters flow scans this screen at 1440 and 390, including the phone filter sheet, an open drawer and a light reading.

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

**Code-time.** Only the row is navigable — never the row plus nested links. Search and filter live in the URL. Closed tickets stay listed. The list is the customer's own requests only; another person's ticket is P-21, not an error. Empty and no-matches differ by active filters, as P-08. Loading follows the same recipe. S-02 delivers the shell and the real list; S-03 makes New request and row open live; S-04 makes search, filter and pager live. Updated times display as a relative label inside `<time datetime>` — `just now` under 60 s, minutes under 60 m, hours under 24 h, days under 30 d, then a day-level date such as `5 Dec 2026` — with the absolute value in the attribute and the label server-rendered. S-12 adds the accessibility gate: the ticket list and filters flow scans the customer list at 1440 and 390.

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

**Composition.** `AppHeader` plus rail → the compact staff head (`Queue` back link, ticket key, subject `h1` with the staff `StatusBadge` dot+word pill beside it at wide widths, secondary `Change status` top-right on the wide layout and the `Ticket details` entry below it, no Opened/Updated timestamps) → the thread of `MessageEntry` and `TicketEventLine` merged chronologically with a quiet `Load earlier messages` control above the list when older pages exist → the composer (`Textarea` labelled "Message", `Reply`/`Internal note` tabs, quiet `Attach file`, `Send reply`, no Cancel) pinned at the foot of the bounded conversation column → a right rail of read-only `RailSection`s (Assignee `PersonRow`, Priority glyph+word, Status dot+word plus quiet `Close ticket` only at `resolved`, Requester avatar/name/count, Attachments flat download rows), each editable section behind a quiet `Change`. Phone and tablet reach the same facts as a summary strip plus the `DetailSheet`: a right panel at 834 and a full-screen sheet at 390 carrying 2-column radiogroup tiles in Status→Priority→Assignee order, then Requester and Attachments. There is no `HistoryRow` and no History section in the rail or sheet: ticket history renders only as thread event lines, so the framed history section must not be ported.

**Geometry.** Content 1176: the compact head band, then two columns from y 180 — 872 for the thread and composer, 280 for the rail, 24 px apart. The thread is detached `MessageEntry` rows with 24 px gaps and no card, and the composer is the thread column's pinned foot. In code the page column is height-bounded to the first viewport (`calc(100svh-3.5rem)` under the 56px header): below the wide layout the thread scrolls internally and the composer or closed notice stays pinned in view; at wide widths the column is content-sized on short threads (no dead void, composer never below the fold) and caps with internal thread scroll on long ones. At tablet width the thread list keeps its horizontal padding so timestamps never sit flush to the card edge. The phone/tablet summary strip gives the Status column the widest share and never truncates its label, so "Waiting for customer" always renders in full at 390. The frame is 960 tall, not 900, and the conflict frame is content-sized at 1026.

**At 390.** One bounded column under the fixed header: `TicketSummary` (Assignee, Priority and Status in full words, no ellipsis), the scrolling thread, then the pinned composer; quiet `Close ticket` sits right-aligned below the strip only when the ticket is `resolved` (SPEC §10 wins over the in-progress frame — see Code-time). The rail becomes the summary plus the `Ticket details` full-screen sheet with radiogroup tiles. A closed ticket replaces the composer with the pinned closed notice and its `Reopen ticket` action, inside the first viewport without scrolling the page.

**Code-time.** The composer tabs are one labelled tablist ("Reply" / "Internal note", region label "Reply") with arrow keys and one `aria-controls` panel per tab; each panel has the visible label "Message" and the placeholder "Write your message", and there is no composer `Cancel`. Enter submits the active panel's draft and Shift+Enter inserts a newline; Enter is ignored during IME composition and with Ctrl, Cmd or Alt held, and while a send is pending the button reads "Sending reply". Enter with an empty draft shows the normal "Enter a reply." validation. Times display as a relative label inside `<time datetime>` with the absolute value in the attribute, server-rendered. The rail/sheet editors are 44px tiles in `role="radiogroup"` grids (`DetailChoice`: checked is the secondary fill with a tick, disabled is the disabled ink and never submittable): Status renders all five statuses with only the current status (checked) and the SPEC §10 staff-allowed next statuses enabled, Priority renders all four and is fully disabled on `closed` with its reason, and Assignee renders `Unassigned` plus the eligible staff with an ineligible current assignee as a disabled checked tile. Selecting a tile by click, arrow key or Space commits immediately — there is no Enter/blur commit and no unsubmitted navigation state. Rail sections rest read-only behind quiet `Change` buttons (accessible names "Change Assignee" etc.); `Change` expands that section's editor in place and moves focus to the checked (or first enabled) tile, Escape or the editor's quiet `Cancel` collapses it and returns focus to its `Change` button, and the head `Change status` trigger expands the rail Status editor the same way. The live hooks keep the CAS payload built from hidden fields plus the given value (never the DOM), the self-target guard, `aria-busy` pending without disabling or losing focus, success adoption, error reset to the last server-accepted value (a conflict keeps the attempted tile, disables the group and moves focus to `Review the latest`), the session `Sign in` link, the suppressed announcement while a notice shows, and post-submit re-assertion over the radio inputs; rail and sheet are separate mounted instances converging from server props. Cancelling a rail editor while its submit is still pending unmounts that local control (the action is already dispatched) — accepted and recorded here. On a closed ticket the wide rail and head are fully read-only (no `Change`, `Close ticket` or `Change status`), while the sheet still offers the legal `Open` status tile and live assignee tiles with priority disabled — a recorded residual. The rail Assignee `Change` is also hidden where the actor cannot reassign or the staff list failed; the sheet then shows the held tiles with their reason or notice. Reply conflicts are a real 409 rendered as a warning panel above the composer with solid primary `Review the latest` (see S-07 delivery); mutation-control conflicts keep the inline notice with its review link. Attachment, waiting, resolved and closed states are FLOWS copy states. Drafts survive failure and session expiry. S-12 adds the accessibility gate: the ticket thread and reply flow scans the staff thread, composer and validation error at 1440 and 390.

**Thread pagination delivery.** The server renders the newest 50 messages and an opaque cursor; `Load earlier messages` calls `loadEarlierRepliesAction` with `orgSlug`, `ticketId` and the cursor. While pending the control sets `aria-busy`/`aria-disabled` and guards re-entry without native `disabled`, so focus stays on it; a successful older page prepends by message id, preserves the scroll anchor, and announces "Earlier replies loaded" (or "No earlier replies") politely. The control remains while `hasMore` is true and unmounts at the end, when focus moves to the oldest loaded entry matching `[data-message-entry], [data-history-event]`. Failure keeps the current thread and shows "Earlier replies could not be loaded. Try again." above it; validation, session and forbidden action notices keep their server sentences. Pending scroll anchors clear on errors, no-op prepends and transition settlement. An overlapping server refresh merges unseen rows and preserves the current older-page boundary; a disconnected refresh with more than a page of new messages replaces the stream from the newest page and discards stale in-flight responses, without gaps or duplicates. Rail/sheet Attachments cover loaded pages only; older pages add their attachments to the stream but not to the server-rendered rail.

**S-10 delivery.** `TicketEventLine` is a direct `<li data-history-event={eventType} tabIndex={-1}>` child of the thread list, so the phone latest-five CSS window keeps counting merged entries; `MessageEntry` keeps `[data-message-entry]`. Both staff and customer threads accept `events` and merge at render time via `mergeThreadTimeline` (normalised ISO timestamps compared as epoch milliseconds; equal timestamps put the message before the event, then id ascending). Staff see every ticket audit event plus public and internal messages. Each event line shows the actor label, the action phrase and a relative `<time datetime>`: the display name, "Deleted User" for a deleted or missing profile, and "System" for a system or null actor; FLOWS P-10 owns the staff phrases and fallbacks. The thread stays keyset-paginated at 50 messages a page; while `hasMore`, the merged list is sliced from the first message to keep a contiguous newest suffix, and the remaining event lines appear when their page loads. The load-earlier control's unmount focus target is `[data-message-entry], [data-history-event]`. No History rail or sheet section is rendered.

**S-05 delivery.** S-05 delivers the head, the thread with public replies and internal notes, the composer and the rail facts; its earlier disabled native-select controls are superseded twice over — made live by S-06/S-07 and restyled by the frame-parity pass into read-only rail facts with radiogroup-tile editors (see Code-time and the S-06/S-07 deliveries). Attachments are delivered (S-08 and the parity pass, below); ticket history is delivered as thread event lines (S-10 delivery). The composer's tablist and region label read `Reply`, the tabs are `Reply` and `Internal note`, each textarea is visibly labelled `Message` with the placeholder `Write your message`, and there is no composer `Cancel`. The back link reads `Queue` and restores the queue URL carried in `from`. Phone and tablet reach the rail as the summary strip plus the `Ticket details` sheet/panel.

**S-06 delivery.** The Assignee editor is live in the rail (behind `Change`) and in the `Ticket details` sheet; assignment never changes status, and in the sheet it stays available on a closed ticket while the wide rail rests read-only there. The `Fact` renders the `Assignee` caption once with id `${idPrefix}-assignee-label`; the tile group is a `role="radiogroup"` labelled by that id (`aria-describedby` only for the agent/staff-list reason at `${idPrefix}-assignee-reason`) with radio name `assigneeUserId` and values `ASSIGNEE_UNASSIGNED` (`unassigned`) or a user id, never an empty string. Owners and admins get `Unassigned` plus active staff in `listAssignableStaff` order. Agents get `Unassigned` plus themselves on unassigned or self tickets; on a teammate's ticket the rail hides `Change` and the sheet shows the current assignee as a disabled checked tile with "Only owners and admins can reassign another teammate's ticket.". Selecting a tile submits at once (click, arrow keys and Space all check the tile); there is no Enter/blur commit, and Escape resets the checked tile to the last server-accepted assignee without submitting. While pending the group sets `aria-busy` and ignores changes without native `disabled` or focus loss; a conflict disables the tiles and moves focus to the `Review the latest` plain `<a>` full-document reload of the ticket URL preserving `from`. On any error the tiles reset to the last server-accepted assignee so the same choice can be selected again; a session expiry renders the `Sign in` link to `/login?reason=session-expired&next=<current ticket URL>`; a staff-list failure holds the tiles with the staff-list notice without labelling the current assignee as ineligible. One persistent `sr-only` `<p role="status" aria-live="polite">` inside the control is not remounted on version changes so the success text survives revalidation, and announcements are suppressed while a notice shows. Tiles are 44px at every pointer, checked tiles take the secondary fill with a tick, and rail and sheet are separate mounted instances converging from server props when `version` or the assignee changes. The prototype rail assignee link is not wired.

**S-07 delivery.** Priority and Status are live as radiogroup tiles in the rail editors and the `Ticket details` sheet, and the rail/phone close and closed-notice reopen actions are live; FLOWS P-10 Copy owns their labels, reasons, announcements and failure/conflict copy. The pure/live split mirrors `AssigneeControl`/`AssigneeControlLive`. `TicketDetailsBody`'s `Fact` owns `${idPrefix}-priority-label` and `${idPrefix}-status-label` once; the pure priority control renders the closed reason id `${idPrefix}-priority-reason` itself. Option values are enum values, never empty. Status tiles render all five statuses in `TICKET_STATUSES` order with only the current status (checked) and `nextStatusesForStaff(current)` enabled — every other tile is disabled and can never be submitted, which is how the frame's all-five sheet stays inside SPEC §10. Priority tiles render all four priorities in `low, normal, high, urgent` order and are disabled as a group on `closed` with the reason. Rail sections rest read-only behind quiet `Change`; expanding an editor focuses its checked tile and Escape or `Cancel` collapses it back to the `Change` button, and the head secondary `Change status` expands the rail Status editor. Selecting a tile submits at once; a client guard never submits the last server-accepted value; Escape also resets the checked tile to the accepted value; pending uses `aria-busy` and ignores changes without native disable or focus loss; errors reset to the last server-accepted value for retry (conflicts keep the attempted tile). Conflict disables and moves focus to the review-latest plain `<a>` full-document reload preserving `from`; the session link uses `/login?reason=session-expired&next=<current ticket URL>` (the retained server sentence). One persistent `sr-only` polite status inside `[data-status-control]`/`[data-priority-control]` is not remounted on version changes, and announcement version guards are suppressed while a notice shows. Background contracts are unchanged: the submit payload is built from state and hidden fields and never the DOM value, the hidden `version` is always the ticket prop, rail and sheet converge from server props when `version`, status or priority change, and the sheet path is exercised at 390. Quiet `Close ticket` renders beneath the rail Status fact and below the phone summary strip only at `resolved`, and is fully absent on a closed ticket's rail and head; SPEC §10 wins over the frames' in-progress `Close ticket`, which is not shown — a recorded residual. The closed notice carries `data-staff-closed-notice` and `aria-labelledby="staff-closed-title"`, the wide body at `md` and up and the short phone body below it, and primary `Reopen ticket` (right-aligned wide, full-width on phone); the current closed frames draw the same action. Reopen and close submit `field=status` with hidden `orgSlug`, `ticketId`, `version` and `status`; on conflict they disable and move focus to the review link, and on success reopen moves focus to the composer textarea `#reply-body-public` while phone-close moves focus to the closed-notice title. Closing a ticket discards composer drafts (intended). The reply live form carries hidden `version` in both the main and expired branches inside the geometry-neutral root `[data-reply-composer-live]`. On reply conflict the draft stays byte-identical, the notice is a warning panel (`InlineNotice` panel treatment) above the composer and below the thread with solid primary `Review the latest` as the screen's only primary action, `Send reply` is held in the muted-outline held variant without changing its label, Enter-to-send is prevented or swallowed, attachments are disabled for that surface, and tabs and textarea stay live; focus moves to the review action and no revalidation runs on error. The panel placement supersedes the earlier recorded deviation that put the conflict action in the composer notice slot below the panels. Attachments delivery (including the rail/sheet Attachments section, present when closed, omitted when the ticket has none) is recorded under **S-08 delivery**; ticket history is recorded under **S-10 delivery**.

**S-08 delivery.** `AttachmentField` is pure/live with two variants over one authenticated transport (standard Storage POST with the user session JWT, no signed upload URL; ADR-0021): the `composer` variant is the quiet ghost trigger — staff `Attach file` in both P-10 panels (both fields stay mounted so drafts survive tab switches, `showLimits` off, no limits line in the staff composer) — and the `dropzone` variant belongs to P-12 (below). The pure component renders the labelled file input (`multiple`, `accept` covering the allowed MIME types plus `.txt`/`.csv`/`.md` extensions, resets its value after selection, focus returns to it after row removal) and the row state; it never renders hidden inputs and implements no drag-and-drop handlers (the dropzone is a label that opens the same input). The live wrapper in `[data-reply-composer-live]` keeps independent attachment state per visibility (`Reply` and `Internal note`), renders hidden `attachmentIds` outside the tabpanels for the active panel only and only for `Uploaded` rows, and clears the sent panel keyed on the action state's visibility so an internal file can never submit as public (or vice versa). Rows are flat hairline rows, never cards: file glyph, truncated name with the full name in `title`, right-aligned size, percentage and a "x MB of y MB" line under a determinate bar while uploading (`Uploading {name}` accessible name, `aria-valuetext` carrying the percentage, percentages never live-announced), "✓ Uploaded" in success ink when finished, a "Too large" tag for size rejections only, and quiet `Remove`/`Try again` — `Remove` deliberately stays on uploading rows so abort-on-remove stays reachable, a retained residual against the frames. Reasoned rejections render their frame line above the list ("{name} is {size}. Each file must be 10 MB or less." for size; the retained FLOWS reason sentences for type, count, total, quota and signature) and suppress the inline notice; unreasoned transient failures keep the inline notice. Deterministic rejections (`type`, `size`, `too-many`, `total-size`, `quota`, `signature`) show `Remove` only and clear any server id; transient upload/verify/network failures show `Remove` + `Try again`; a remove failure keeps an uploaded or rejected row's prior status and shows the remove-failure notice, while a remove failure on an uploading row aborted by `Remove` becomes a retryable rejected row with the notice. A per-row `busy` flag disables `Remove`/`Try again` during its async operation and guards re-entry. Uploading or a reply conflict holds send via the held Button variant (muted outline, never the primary fill) fed to both the button and the Enter-to-send guard with `aria-describedby` pointing at the held-send helper "Wait for the uploads to finish."; this held treatment supersedes the earlier disabled-surface treatment for held send/submit. Rejected/failed rows never block sending, are excluded from batch count/total and hidden ids, and do not require removal before sending. Session expiry from an attachment action renders the composer notice slot with the retained server session sentence and `Sign in` link (`/login?reason=session-expired&next=<current ticket URL>`), not a dead-end row; the saved-draft surface then replaces the composer, uploaded files are not shown after sign-in and must be re-added (pending rows are reaped), with no new expired-file copy. A send-time attachment rejection retains the server validation notice "Check your reply and try again.", preserves the draft and rows, and the user removes any offending row before retry. `MessageEntry` renders each message attachment as a flat full-width `AttachmentRow` (glyph, name, right-aligned size without parentheses, download arrow) linking to `/api/attachments/{id}/download` with `aria-label` `Download {name} {size}`, never a storage path; the same rows form the rail/sheet Attachments section (thread order across the loaded thread pages; older pages add to the stream but not to this server-rendered rail, staff surface only, present when closed, omitted when empty). The download Route Handler returns a blank 404 for unauthorised hits (anti-oracle). Removing an uploading row aborts its in-flight XHR; there is no composer `Cancel` to clear drafts — drafts and uploads clear only by sending, per-row `Remove`/`Try again`, or leaving.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-10, §8.3–§8.6; [DESIGN §Components](DESIGN.md#components) for `RailSection`, `MessageEntry`, `TicketEventLine`, `DetailSheet`, `TicketDetailsBody`. Prototype: the rail assignee link is not wired.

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

**Composition.** `CustomerHeader` → `BackLink` ("My requests") → `TicketHead` (ticket key and customer `StatusBadge` dot+word on one line, subject as `h1`, single "Requested {day} {month}" line, no Opened/Updated timestamps) → the public thread only (`CustomerThread` of detached `MessageEntry` rows with the 32px avatar, flat `AttachmentRow`s and merged `TicketEventLine`s, no card, with a quiet `Load earlier replies` control above the list when older pages exist or the phone window can reveal more) → `RequestComposer` pinned at the foot of the bounded column: visible "Reply" label, limits line with quiet "Add attachment", and `Send reply`.

**Geometry.** The 880 column: thread rows are detached with 24 px gaps and no card, message text at the 660 px measure. In code the column is height-bounded to the first viewport on a phone (thread scrolls internally, composer or closed panel pinned in view) and from `md` up is content-sized with a viewport cap: short threads sit directly above the resolved warning and composer in normal flow (no sticky-footer void, and the warning can never paint over the last message), long threads cap and scroll internally. The frames' 940/920 heights are content-sized readings of the same layout, not new layouts.

**At 390.** Head compact, composer pinned in the first viewport, resolved warning directly above it in flow; no horizontal scroll. The server renders the newest page of up to 50 messages and event lines merge with them at render time; the phone latest-five window counts merged entries, so with more than five entries the initial view shows the latest five under a quiet `Load earlier replies`, which reveals the loaded older entries in one step and, while `hasMore` is true, requests older pages from the opaque cursor until the control disappears. Each activation fetches one 50-message page; event lines older than the oldest loaded message stay hidden until their page loads. At `md` and up the loaded page shows in full with the same control while older pages exist; a single-page thread has no control at that width. Staff threads page the same way with `Load earlier messages`; no thread loads every message up front.

**Code-time.** Internal notes and staff-only attachments must never reach the payload (the customer surface receives public messages only, so no rail Attachments list exists here). `loadEarlierRepliesAction` resolves the organisation and membership again, parses `orgSlug`/`ticketId`/cursor before session lookup, rejects malformed or oversized cursors, and returns public messages only on every page; attachment summaries are fetched in chunks of 50 message ids. `Load earlier replies` uses `aria-disabled`/`aria-busy` with a guarded handler so focus stays on the control while pending; when the control unmounts focus moves to the oldest revealed entry matching `[data-message-entry], [data-history-event]`. Prepend preserves the scroll anchor and merges only unseen message ids; errors, no-op prepends and transition settlement clear the anchor; an overlapping refresh merges unseen rows preserving the boundary and a disconnected refresh of more than a page replaces from the newest page without gaps or duplicates. Loading older pages announces loaded/no-earlier and keeps the current thread on error, with copy owned by FLOWS. Closed replaces the composer with the pinned panel in the frame's shape: the one-sentence body with secondary `Start a new request` to P-12 (full-width on a phone), which navigates without reopening — the current frames draw the same link and SPEC §10 keeps reopen staff-only. Resolved shows the one-sentence warning "Sending a reply reopens this request. {organisation} will see it as open again." directly above the composer in flow and keeps reply enabled. Send failure keeps the draft. Only the customer's own ticket resolves; anything else is P-21. Enter submits and Shift+Enter inserts a newline, under the same IME/modifier/pending rules as P-10, and an empty draft shows "Enter a reply.". S-03 delivers the head, the public initial message and the closed notice with no composer; S-05 makes reply live and owns the reply-driven reopen; S-07 adds the reply conflict surface and keeps customer reopen reply-only, with no explicit customer reopen action. Times display as a relative label inside `<time datetime>` with the absolute value in the attribute, server-rendered. Session expiry uses the P-22 saved-reply surface with the customer destination "Go to your requests". S-12 adds the accessibility gate: the ticket thread and reply flow scans the customer resolved and closed thread at 1440 and 390.

**S-07 delivery.** The P-10 S-07 reply conflict mechanics apply to P-11 with a geometry-neutral root `[data-request-composer-live]` containing both the persistent polite region and the form, and both main and expired branches carry hidden `version`; FLOWS P-11 Copy owns the customer conflict strings. On conflict the draft stays byte-identical, the notice is a warning panel at the top of the composer section (above the "Reply" label) with solid primary `Review the latest` as the screen's only primary action, `Send reply` is held in the muted-outline held variant without changing its label, Enter-to-send is prevented or swallowed, and the textarea stays live; focus moves to the review action and no revalidation runs on error. P-11 has no explicit reopen action and no composer `Cancel`. The panel placement supersedes the earlier recorded deviation that put the conflict action in the composer notice slot below the panels.

**S-08 delivery.** The reply composer uses the same `AttachmentField` pure/live contract as P-10 in its `composer` variant with the customer label `Add attachment` and `showLimits`, so the limits line "Up to 5 files, 10 MB each, 25 MB in total." and the quiet control share one footer line at wide widths (stacked block, then full-width send, on a phone). Flat hairline rows, determinate progress with "x MB of y MB", "✓ Uploaded", size-rejection line and "Too large" tag, retained `Remove` on uploading rows, busy flags, held send and the polite announcer (never percentages) follow the P-10 S-08 delivery; the pure field never renders hidden inputs, and the live wrapper renders active-panel `attachmentIds` outside the tabpanel only for `Uploaded` rows and clears them on `sent`. The customer-side list is public-only: internal notes and staff-only attachments never appear in P-11's payload or DOM. Public message attachment rows render as flat `AttachmentRow`s linking to `/api/attachments/{id}/download` with `aria-label` `Download {name} {size}`, never a storage path; the download Route Handler returns a blank 404 for unauthorised hits (anti-oracle), including an internal-note attachment or another ticket's attachment. Deterministic and transient rejection rows, terminal notices and the retained send-time validation notice ("Check your reply and try again.", draft and rows preserved) follow FLOWS P-11 copy and the P-10 mechanics. On session expiry the saved-draft surface replaces the composer (see P-22); uploaded files are not shown after sign-in and must be re-added (pending rows are reaped), with no new expired-file copy.

**S-10 delivery.** `CustomerThread` renders `TicketEventLine`s merged with the public messages at render time. Customers see only `ticket.created` and `ticket.status_changed` event lines; `TicketEventLine` itself refuses any other event for a customer as defence in depth, and no assignee names ever reach the customer DOM. The line is a direct `<li data-history-event={eventType} tabIndex={-1}>` child with the actor label, the customer action phrase ("created the request", the customer status labels) and a relative `<time datetime>`; a deleted or missing actor reads "Deleted User" and a system or null actor "System". The phone latest-five window counts merged entries and the unmount focus target is `[data-message-entry], [data-history-event]`. No History section is rendered.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-11 and §8.4; [DESIGN §Components](DESIGN.md#components) for `TicketHead`, `RequestComposer`, `TicketEventLine`. Prototype: back to P-09; closed returns to the list.

### P-12 — Create ticket

`/o/[orgSlug]/tickets/new` · customer · primary action: submit request · slices S-03, S-08, S-12

**Frames.** Reference: `kHNOvNjc4m` (idle, 1440).

| State               | Width     | Frame        |
| ------------------- | --------- | ------------ |
| idle (reference)    | 1440      | `kHNOvNjc4m` |
| errors              | 1440×1102 | `qxCAFAJKFn` |
| uploading           | 1440      | `DvKcGNgwNU` |
| phone — new request | 390       | `pvqNd-vGWy` |

**Composition.** `CustomerHeader` → `BackLink` ("My requests") → `RequestHead` (`h1` "New request" plus the lead "Tell us what is happening and we will reply here." — no limits there) → the form: `Input` subject ("Subject (required)"), `Textarea` description ("Description (required)"), `AttachmentField` in its `dropzone` variant ("Attachments (optional)", limits plus types, dashed zone with `Choose files`), Cancel and Submit.

**Geometry.** The 880 form in flow: at rest the fields and dropzone sit directly above the footer with no void; on a phone the Cancel/Submit foot is a pinned sticky bar meeting the viewport edge, while from `md` up the footer is in flow after the fields. The errors frame is content-sized at 1102: the dynamic summary sits above the fields with links between them.

**At 390.** One column with a pinned foot bar: `Cancel` and `Submit request` side by side with the held helper between them while uploads finish, 44 px actions at coarse pointers. The validation state is not drawn at 390; its copy is the 1440 reading.

**Code-time.** Limits and types are stated by the dropzone before upload and enforced again on submit. The dropzone is visible in the empty, files and error states (a rejected row turns its border and glyph to the error treatment) and is replaced while uploading by the "Uploading {n} files" heading and list; the file input stays mounted in every state (`multiple`, the same `accept`, reset after selection, focus back to the input after row removal) with accessible name "Choose files" matching the visible pill, and activating the zone opens it — no drag-and-drop handlers are implemented. Validation uses `aria-invalid` and `aria-describedby` with a dynamic error summary naming each invalid field ("Check {n} field(s) before you submit.", links Subject / Description / Attachments to their focus targets, summary taking focus on submit error); a failed submit with no fieldable entry instead shows the retained server notice. Submit is guarded against a double submit, stays enabled as a primary alongside rejected rows, and is held only while uploading or pending. S-03 delivers subject, description, submit and the error summary; S-08 makes attachments live. Rejected file, total exceeded, quota exhausted and duplicate are FLOWS copy states. S-12 adds the accessibility gate: the create ticket flow scans the empty-submit validation summary, a filled form and a rejected attachment at 1440 and 390.

**S-08 delivery.** Limits and the types sentence are shown once, by the dropzone itself (`AttachmentField variant="dropzone" showLimits`); `RequestHead` carries no limits line, and the P-10 staff composer shows no limits line while the P-11 customer composer shows the shared limits copy beside `Add attachment`. The control and rows use the same pure/live contract and accessible mechanics as the P-10 S-08 delivery: labelled file input, multiple, `accept` covering the allowed MIME types plus `.txt`/`.csv`/`.md` extensions, reset after selection, focus back to the input after row removal, per-row busy flag, determinate progress bar with accessible name `Uploading {name}`, percentage and "x MB of y MB" visible while uploading, row uploading until verify returns, the "{name} is {size}. Each file must be 10 MB or less." rejection line with a "Too large" tag and error-treated dropzone for size, the FLOWS reason lines for type, too-many, total-size, quota and signature, deterministic rejections showing `Remove` only and clearing any server id, transient failures showing `Remove` + `Try again` (with `Remove` retained on uploading rows to abort), remove failure keeping an uploaded/rejected row's prior status (an uploading row aborted by `Remove` becomes retryable rejected) with the FLOWS notice, the `{name} uploaded`/terminal-notice polite announcer, and no percentage announcements. The pure field never renders hidden inputs; the form renders hidden `attachmentIds` only for `Uploaded` rows. Submit is held while uploading in the muted-outline held variant (pending keeps the primary label "Submitting request"), with `aria-describedby` pointing at the held helper "Wait for the uploads to finish."; rejected/failed rows never block submit, are excluded from batch count/total and hidden ids, and do not require removal before sending — on a failed submit any rejected row makes "Attachments" a linked entry in the dynamic summary. Cancel is the existing link to P-09, not a new dialog: files are abandoned and lazily reaped at the next upload intent. On action error the typed values and uploaded rows stay; session expiry keeps the existing saved-draft surface (uploaded files must be re-added after sign-in; pending rows are reaped) and no new expired-file copy. A send-time attachment rejection with no fieldable entry uses the retained server summary "Check your request and try again." and preserves the draft and uploaded rows.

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

**Composition.** `AppHeader` plus rail → `PageHeader` with the title, the count and Invite member → post-action or conflict notices above the toolbar → `SearchField` plus role and status `FilterSelect`s above the panel → the panel with a six-column grid of `MemberRow` → a `RowMenu` trigger per row → `Pagination`; `AlertDialog` for role change and removal, and the post-action frames carry an `InlineNotice` success.

**Geometry.** Content 1176: the `h1` at y 88 with the count beside it, the toolbar above the panel at y 166, then the 609 px table/panel from y 218 holding eight of ten 64 px rows; the pager is 156 wide at y 781. The owner row has no action cell and explains the protection instead. A post-action or conflict notice sits between the page head and the toolbar, full width above the panel.

**At 390.** Stacked record cards with radius 12 and gap 8, each carrying the record name and a compact meta line with visible Added and Last active labels; eight rows a page, pager at the foot; Invite member is a compact 116×44 action beside the title and the row menu opens as a sheet. The 200 px overlay is a prototype surface, not a screen.

**Code-time.** The list is the six-column `MemberRow` grid — Member / Role / Status / Added / Last active / actions — eight rows a page; at 900px and below the rows become stacked record cards with the compact meta line; search and filters (`q`, `role`, `status`, `page`, with page 1 omitted) live in the URL, search escapes `\`, `%` and `_` like the queue, the role filter offers all four roles and the status filter Active/Suspended/Removed/Deleted, and ordering is active owner first, then `display_name` asc and `user_id` asc. The search placeholder is "Search members" in a 320px desktop field. The pager is hidden when there is only one page or no results. There is no email column: profiles carry no email and no privileged auth email read is added, so the member cell shows the display name only. Added is `memberships.created_at`; Last active is `profiles.updated_at`, the only record-activity timestamp (a known limit, not presence). The `RowMenu` offers only legal actions: promote agent to admin or demote admin to agent, suspend an active member, remove an active or suspended member, and reactivate a suspended or removed member; an active owner row shows "The owner cannot be removed, suspended, or demoted." with no actions, and a `deleted_user` row shows Deleted User / Deleted with no actions and no restore note. Agents see the read-only list with no actions or Invite; Invite member links to P-14 for owners and admins; customers get P-23. In the `/demo/o/[orgSlug]/members` Showcase workspace the page passes `readOnly` to `MembersPanel`/`MemberRow`, so every demo role sees the read-only list with no mutation menus/dialogs, and the conflict panel's "Review the latest" reload keeps the `/demo/o/...` mode-correct href. Promotion, demotion, suspension, removal and reactivation are `alertdialog`s naming the consequence with the copy from FLOWS; the role-change action reads "Change to admin" or "Change to agent" and the removal action reads "Remove {name}". They submit pending-guarded actions that CAS on the expected role/status. A stale-version conflict shows the conflict panel ("This changed while you were working" with "Review the latest") whose plain reload link preserves the search and filters; success announces `role="status"` and updates the row in place. The member count reports the filtered result count (the frame's overall "0 of 10" needs an unfiltered count query this slice does not add). Loading follows the shared recipe, Escape closes a dialog and returns focus to its trigger. The prototype P-10 rail link is not wired; P-13 is reached from staff navigation. S-12 adds the accessibility gate: the member and invite management flow scans the owner and agent lists, the row action menu and a confirmation alertdialog at 1440 and 390, with a light reading.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-13 and §8.6; [DESIGN §Components](DESIGN.md#components) for `MemberRow`, `AlertDialog`, `RowMenu`, `Pagination`; [SPEC](SPEC.md) membership rules. [ADR 0023](adr/0023-account-lifecycle-and-unassignment.md).

### P-14 — Invitations

`/o/[orgSlug]/invitations` · owner and admin · primary action: create an invitation · slices S-02, S-11, S-12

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

**Composition.** `PageHeader` with the title and the count → a `SettingsSection` create form (address `Input` plus role `Select`) whose footer holds Create invitation → the list of `InvitationRow` → a right-hand result column beside the create form for the one-time link or revoke notice → `CopyField` for the one-time link → a `RowMenu` per row.

**Geometry.** Two blocks in the 1176 content: the create section 720 wide by 379 tall at y 174, then the full-width list 1176 by 234 from y 577; the result column sits beside the create form at y 174 so a revoke notice does not push the create form or list down.

**At 390.** Both blocks go full width; stacked invitation rows are separate record cards with radius 12 and gap 8 and a compact meta line carrying visible Sent and Expires labels; the result column replaces the form when a link is issued and the notice stays visible when a row is revoked.

**Code-time.** The link is shown once and never recovered; resending replaces it. The one-time link panel shows the retrieval sentence in the `InlineNotice`, then "Invitation for {email} as {role}." as its own line, then `CopyField`; the frame-only "Sending a new invitation replaces this link." caption is not ported. `CopyField` has a `copied` prop but no drawn state, so the copied confirmation and its announcement are code-time. The menu follows status — pending Resend and Revoke, expired Resend, revoked nothing — and no status offers Copy link. Revoke is a live `alertdialog` naming the consequence with the copy from FLOWS; only pending invitations can be revoked, and the action updates the row and announces success in the right-hand result column. Duplicate address offers resend instead of a second invitation. Resend, invalid address, failure and conflict are copy rows. The row menu is 224 wide with 36px items at fine pointers and 44px at coarse; the 200px menu overlay on the canvas is a prototype surface, not a screen. The role field defaults to Customer, the least-privilege choice; no document fixes a default. S-12 adds the accessibility gate: the member and invite management flow scans the create form, the revoke confirmation alertdialog and the filtered empty list at 1440 and 390.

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

**Code-time.** Save and Discard stay inert until a field differs from the saved values. A slug change is the plain confirmation tier and names the redirect consequence. Save posts the loaded slug as the hidden `expectedSlug` token and the update CASes on id and slug; a stale concurrent save shows the error notice "Settings are out of date" with "Reload latest". Validation reuses P-12's error-summary pattern; the saved state is an `InlineNotice` success announcing `role="status"`. The shared organisation-page guard used by settings, invitations and tickets orders session, membership under claims, canonical slug redirect (preserving the query string) and role; the ticket queue keeps its inline canonicalisation. Permission denied is P-23. There is no empty state and no deletion, billing or ownership control.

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

**Composition.** `AppHeader` plus rail → `PageHeader` titled `Dashboard` with the queue total → the `Counts` region (`aria-label="Counts"`) with visible `By status`, `By priority` and `By assignee` group headings over 11 `StatCard`s → the `Queues` region (`aria-label="Queues"`) with `Your work` and `Unassigned` panels of `QueueRow`s, each with a visible `View queue` link. Zero tickets renders the PageHeader meta `0 tickets` plus one `EmptyState` (`aria-label="Ticket counts"`) instead of both regions.

**Geometry.** Counts panel 1176 by 532 at y 174, queue panels 1176 by 684 from y 738. Both desktop frames and the phone frame are content-sized because eleven counts plus two queue panels do not fit the standard heights.

**At 390.** Counts stack; each queue previews three rows and View queue opens the phone queue; the menu button opens the phone navigation.

**Code-time.** Counts reconcile with the queue — 38 tickets over the status and priority breakdowns, four unassigned and six assigned to the viewer (closed tickets included, matching P-08's assignee filter) — and the staff label is "Waiting for customer". Every card is one whole-card `next/link` anchor (no raw `<a>`) carrying the canonical P-08 filter query: `status=open|in_progress|waiting_for_customer|resolved|closed`, `priority=urgent|high|normal|low` in the explicit order urgent, high, normal, low, and `assignee=<viewer UUID>` or `assignee=unassigned`. The frame's `in-progress`, `waiting-for-customer` and `assignee=me` hrefs are prototype placeholders, never production. All 11 cards, including `Assigned to you` and `Unassigned`, show the count, the label and `of {total} tickets`, using `ticket` when the total is 1. Queue panels preview at most `DASHBOARD_PREVIEW_LIMIT = 6` rows at desktop widths, with CSS revealing only the first 3 below `md`; rows link to P-10 with `from` set to the canonical filtered queue URL, and the visible `View queue` links carry the accessible names `View queue, assigned to you` and `View queue, unassigned`. Zero tickets (`total = 0`) is PageHeader meta `0 tickets` plus one `EmptyState` section `aria-label="Ticket counts"` reading `No tickets yet` over `When a customer writes in, their request appears here and in the queue.`, with `Invite a customer` linking to `/o/[slug]/invitations` for owners and admins or the disabled control with `Only owners and admins can invite customers.` for agents; there is no counts grid and no queues region. With a total above 0, a panel with no rows keeps its heading and `View queue` and carries an sr-only `No tickets in this view.` Freshness: `CountsFreshness` always renders a wrapper with its mount-ready data attribute; it checks the revision on window focus, visible `visibilitychange` and every 30 s only while visible, skips checks while one is in flight, and ignores failed or null results. When the checked revision differs from the page's revision it shows the frame's warning row in the `InlineNotice` warning treatment: a persistent `role="status"` live region whose title line is `<time datetime={updatedAt}>Updated {HH:MM}</time>` (page-read time, UTC `en-GB`, full ISO in the attribute) over the exact body `A teammate changed tickets since this page loaded. These counts may be out of date.`, beside a separate secondary `Refresh counts` button outside the live region. The button uses `aria-disabled` with guarded re-entry while pending, never native `disabled`; refresh runs `router.refresh()` inside `useTransition`, keeps the counts rendered (never zeroed or dashed), moves focus to the first refreshed `StatCard` link before the notice hides, and announces `Counts refreshed` in a persistent polite region. The notice also hides when props change or the transition completes even if the revision is unchanged. `Updated HH:MM` is the documented absolute-clock exception to the relative timestamp rule. First load keeps the real `PageHeader` and shows the counts and queues skeleton with `aria-busy` and one sr-only polite `Loading counts`; failure renders `DashboardFailure` with `Dashboard could not be loaded`, `Your counts and your work are unchanged. Nothing was lost.` and a `Try again` link to canonical `/o/[slug]`. The staff P-08 page renders the same `CountsFreshness` when both its summary and revision are non-null; P-09 has no stale state.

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

**Composition.** `PageHeader` → three `FilterSelect` controls (event type, actor, date preset defaulting to All time) in one GET form → eight `AuditRow`s in a table → `Pagination` → the footnote. Below `md` the filters collapse into the existing bottom `Sheet` titled `Filters` with `FilterOption` links.

**Geometry.** The 609 px table from y 218 holds eight 64 px rows; pager 196 wide at y 781. Tablet shows six rows and phone four: viewport crops of the same fixed eight-row page, not different page sizes.

**At 390.** Rows stack inside a `role="table"` with a hidden caption and rowgroups rather than orphaned rows; the header and cell labels stay in the accessibility tree (visually hidden, never `display:none`), and the filters open the `Filters` sheet.

**Code-time.** `role="table"` with an `aria-label`, a hidden caption, two `role="rowgroup"`s (header and body), `role="row"`, `role="columnheader"` and `role="cell"`; the pager sits outside it. Times are `<time datetime>` with relative labels. The three filters and pager live in the URL as `type`, `actor`, `range`, `page` and `asOf` in that order, canonical (page 1 and `range=all` omitted; malformed values fall back to defaults; `hasAuditLogFilters` ignores `page` and `asOf`). `asOf` is the newest `(created_at, id)` snapshot boundary pinned on first load: count, actors and rows are bounded by it, the relative date presets are measured back from it rather than request time, paging keeps it, and when newer matching events exist the record offers "New events available, refresh" (dropping `asOf` and page for a fresh snapshot). The page size is fixed at 8 rows at every width, and the queue pager carries the summary with no noun (`Showing 1–8 of 24`). Invitation targets link to P-14 and membership targets and actors to P-13 at the same width class. Owner and admin only: an agent gets P-23 with the audit-log copy, a customer P-23's customer copy. The page header and filter toolbar render first; a Suspense boundary streams the record and renders the polite `Loading events` status with `aria-busy` while rows load (the previous pager stays visible during client transitions), so header and filters survive loading and filter navigation. The empty log has no pager; a page past the end returns to the last page. first load, page two and failure are copy rows (no frames). Failure renders `Audit log could not be loaded` over `Nothing has changed. Your filters are still applied.` with `Try again`; empty and filtered-empty copy is FLOWS P-17's.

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

**Composition.** `AppHeader` bell (badge plus accessible name) → `NotificationPanel` 380 wide anchored under the bell → `NotificationItem` rows → Mark all read as a `QuietAction`. The same panel content renders in the phone sheet.

**Geometry.** Panel 380 wide and capped at the viewport height, anchored to the bell trigger: eight pixels below the trigger's bottom edge (`sideOffset` 8) and right-aligned to the trigger (`align="end"`), so at 1440 it measures x 988, y 54 against the bell at x 1332–1368 (the trigger sits 56 px left of the header's content edge, beside the account control). The drawn composite places it at x 1028, y 64, eight pixels under the header and right-aligned to the content edge; the shipped trigger anchor is the recorded code-time deviation. Rows are inset so focus rings are not clipped. The empty panel is shorter; the phone sheet is full height.

**Known limit.** The panel lists only the newest 30 alerts (the page size) and has no pager or "load more": older alerts remain counted in the bell but are not reachable from the panel.

**At 390.** The panel becomes a full-height sheet at 390 by 844, full width from the right edge. No phone overlay frame is used.

**Code-time.** The panel is a dialog-style popover at 768 px and wider and a sheet below it: focus moves in, is trapped, Escape closes it, and focus returns to the bell. The accessible name carries the count — "Notifications, 3 unread" — and the empty state reads "Notifications, no unread alerts"; the sheet's close control is named "Close notifications". Mark all read stays available while unread exist, but only inside `/o/[orgSlug]` (the unread count and list are user-global, so the count is reconciled by re-query rather than zeroed). The bell renders on every authenticated screen, including `/organisations` and a verified-session `/invite/[token]`; `/login` has none. Alert rows go to P-10 for staff and P-11 for customers by role, and selecting one marks it read and closes the panel. Alerts for a lost organisation disappear. Live arrival is announced through one polite live region and never moves focus. Loading is three skeleton rows with `aria-busy` and one polite "Loading notifications"; failure is an `InlineNotice` inside the panel with retry. Read and live-arrival states are copy rows.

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

**Composition.** `AuthShell` at 560 (its `state` width, not the 400 card) → a "Back to organisations" link to `/organisations` → the `h1` landing → five `SettingsSection`s: profile (`AvatarField`, name, email), appearance (`ThemeToggle`), language (`LocaleSwitcher`, rendered only when `I18N_ARABIC_ENABLED` is on), organisations (`MembershipRow` list), and account (sign out and delete account) → `InlineNotice` for the saved state.

**Geometry.** One 560 px column at x 440 — no rail and no organisation chrome, because the route is account-scoped. The five sections are 560 wide and content-sized, stacked below the lead in Profile, Appearance, Language, Organisations, Account order; the back link to `/organisations` sits above the landing; the built reference stack begins around y 204 at 1440. The canvas P-19 frames predate the merged section model; follow this sheet.

**At 390.** 358 wide, sections stack (built reference height ~1464), membership rows become stacked records whose Role and Status cells carry hidden labels.

**Code-time.** The back link to `/organisations` sits above the landing and renders regardless of the language flag, with the shared back-affordance treatment (muted to foreground ink, focus ring, 44px coarse target, RTL-rotated arrow). The five `SettingsSection`s are profile, appearance, language, organisations and account. The language section sits immediately after Appearance and holds the same two-option `LocaleSwitcher` radiogroup as P-01 (endonym labels with their own `lang`, `w-fit`, 44px coarse targets); a choice sets the cookie and reloads the current URL and query, so non-draft form edits are lost while sessionStorage drafts and pending sends restore. The profile section renders `AvatarField` with the current avatar or initials, the file input labelled "Upload photo" accepting PNG, JPEG or WebP, "Remove" gated on a non-empty photo as a normal keyboard-operable button, the display name field, the verified auth email read-only, and "Save profile"; profile and avatar saves announce `role="status"` with the saved notice inside the Profile section and failure copy follows FLOWS. The appearance section is the `ThemeToggle` compact inline two-option radiogroup — arrow keys move selection, crescent Dark / sun Light, 36px group on the control boundary (width `w-fit`, 44px coarse targets) — installed with `next-themes` on the class strategy (`attribute="class"`, `defaultTheme="dark"`, `enableSystem={false}`, `suppressHydrationWarning` on `<html>`), with a root boot script applying the class before first paint, there is no Save, no account or database storage and no operating-system preference; the implementation follows shadcn's [Next.js dark-mode guide](https://ui.shadcn.com/docs/dark-mode/next.md). `AuthShell` uses the primary navy lockup in the light reading and the reverse lockup in the dark reading. The organisations section lists only the caller's active memberships as `MembershipRow`s (organisation, role, status Active; hidden cell labels at 390) and notes that an owner or admin changes roles in Members; non-active memberships are not listed. No memberships shows the P-07 link. The owner block names each active-owned organisation and offers no deletion control; delete account goes to P-20 for non-owners. The shared account menu carries "Profile and account" linking `/account` above "Create organisation", and sign-out stays there; sign-out on this page has no confirmation and returns to P-01. Validation follows P-12, and avatar failure and sign-out are copy rows.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-19; [DESIGN §Components](DESIGN.md#components) for `AvatarField`, `MembershipRow`, `AuthShell`; [ADR 0006](adr/0006-derived-record-visibility.md), [ADR 0016](adr/0016-reading-preference.md), [ADR 0024](adr/0024-private-avatars-and-avatar-downloads.md).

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

**Code-time.** The route renders the deletion panel as its content in the 560px account column, not as a scrimmed overlay; "Delete account" is the card's own heading and the card uses 24px padding at phone and desktop. The confirmation field is labelled "Type {email} to confirm" and Delete is held until the typed string equals the account's address exactly; the action row is right-aligned with Cancel before the destructive Delete account. The owner block names each active-owned organisation, offers no field and no destructive action, and keeps a "Back to account" link to P-19; ownership cannot be transferred in this version, so there is no workaround. Submitting drops the editable field, keeps the confirmed address as plain text once and shows "Deleting account" with "This cannot be undone." Failure keeps the person on the page with retry. Success clears the session and redirects to `/login?reason=account-deleted`, where P-01 renders "Account deleted" over "You have been signed out. Your history stays with your tickets, shown as Deleted User." There is no undo.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-20 and §8.7; [DESIGN §Components](DESIGN.md#components) for `Dialog`, `Input`; [ADR 0007](adr/0007-privileged-operations-and-audit.md), [ADR 0023](adr/0023-account-lifecycle-and-unassignment.md).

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

**Geometry.** A 480 px surface centred; the `h1` is 36/44 at x 510, y 392.

**At 390.** The same surface at 358 with 16 px gutters.

**Code-time.** Unknown route, unknown slug, no membership, a suspended, removed or deleted (`deleted_user`) membership and another customer's ticket all return this one surface with the same status — the interface never confirms that a resource exists. A deleted membership resolves through the no-membership path with no separate surface or distinct copy. Exits go to P-07, or P-09 for a customer with a membership elsewhere. Do not add a 404-versus-403 distinction.

**Read also.** [FLOWS §6](FLOWS.md#6-screen-detail) P-21 and §3; [DESIGN §Components](DESIGN.md#components) for `StateSurface`; [SPEC](SPEC.md) visibility rules.

### P-22 — Error and session expired

In place · everyone · primary action: sign in or retry · slices S-00, S-03, S-12

**Frames.** Reference: `Y2UqjN-FYb` (request failure, 1440).

| State                                          | Width   | Frame        |
| ---------------------------------------------- | ------- | ------------ |
| request failure, filters preserved (reference) | 1440    | `Y2UqjN-FYb` |
| session expired mid-action, draft preserved    | 1440    | `osXnE37bn1` |
| phone — session expired                        | 390×920 | `Z9p2Uhylvx` |

**Composition.** The normal shell with the failed region replaced by `StateSurface` at inline size. A reply session expiry shows the lock state ("Your session ended" / "Sign in to send your reply. You will come back to this ticket.", primary `Sign in again` plus the outline destination — `Go to the queue` for staff, `Go to your requests` for a customer) and the preserved draft as a read-only "Saved reply" card instead of a composer holding text, because the session that would send it is gone. The card heading is semibold; its inset `Not sent` strip ("Not sent — This reply was saved when your session ended.") renders at `md` and up only, and "Saved {day} at {time}" renders as a `<time>` under the draft when the live wrapper captured the save time at the unauthenticated transition. On the wide staff layout the thread is hidden and the state block centres in the conversation foot while the rail rests read-only (its `Change` buttons, quiet `Close ticket`, any open editor and the head `Change status` trigger hidden); below that width the thread, summary strip and card remain as on the phone frame.

**Geometry.** The shell is unchanged; the state block is centred in the panel. The state's title is demoted to `role="heading" aria-level="2"` so the page keeps its own `h1`. The saved-reply card is capped at the thread measure and left-aligned inside the centred block; the phone actions stack full-width while the wide actions sit inline.

**At 390.** 920 tall: the last message above the state block plus the saved-reply card, with stacked full-width `Sign in again` and destination actions and no Not-sent strip. P-11 phone resolved is the precedent.

**Code-time.** Retry stays on the frame and re-issues the request; sign-in goes to P-01 with a return to the same URL. The draft is read-only until the session returns; filters, query and scroll position survive the failure. The `savedAt` timestamp is captured by the live composer wrappers at the moment the unauthenticated transition is observed and passed to the saved-reply surface (omitted only where no save time exists). Repeated failure, the support path and action-already-completed are copy rows. Session notices on non-reply actions (status, priority, assignment, attachments, creation) retain the server sentence "Your session has expired. Sign in again and try again." with `Sign in`. The root crash boundary is not this screen.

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

### Showcase — Portfolio tour (Doop page `BM4AUvVr-U`)

`/` and `/demo` lobbies, then the dedicated demo workspace `/demo/o/[orgSlug]/...` when `DEMO_ENABLED=1` · public visitor, then real demo-session Maya Chen / Jordan Blake / Paul Novak identities in one disposable Harbour Supply workspace (separate named demo cookie/clients; real sessions stay on `/o/...`) · primary action: Take the 90-second tour · plans [portfolio showcase](plans/portfolio-showcase.md), [tour refinement](plans/showcase-tour-refinement.md) · session/route contract [SPEC §5.1](SPEC.md#51-showcase-demo-identity-sessions-and-routes--baseline--adr-0035)

**Frames.** Reference: `SH-01` (lobby, 1440×900); the canonical UI contract is the set below. Copy lives in the `Demo` namespace and [FLOWS §6.2](FLOWS.md#62-showcase-surfaces). The tour refinement adds `TR-01`–`TR-12` (all Draft; owner copy/frame approval is a pre-shipping gate; no Doop edits in this implementation slice).

| Frame   | State                                         | Width     | ID           |
| ------- | --------------------------------------------- | --------- | ------------ |
| SH-01   | Lobby — desktop                               | 1440×900  | `qwwEISsrU5` |
| SH-02   | Lobby — phone                                 | 390×1697  | `D9A-FwhEOm` |
| SH-03   | Tour 1 — customer reply                       | 1440×980  | `DUTpc-WqUG` |
| SH-04   | Tour 2 — support reply and note               | 1440×1320 | `Jkho7uDKPX` |
| SH-05   | Tour 3 — the hidden note                      | 1440×1300 | `2JvVmae33O` |
| SH-06   | Tour 4 — owner dashboard                      | 1440×1380 | `H7XAYsUgOq` |
| SH-07   | Tour 3 — the hidden note (phone)              | 390×1914  | `Lo5MnE8mdt` |
| SH-03r  | Reset demo confirmation — desktop             | 1440×980  | `E8KVInPyY3` |
| SH-07r  | Reset demo confirmation — phone               | 390×844   | `819SZXHab8` |
| SH-01s1 | Lobby — all demos busy (desktop)              | 1440×900  | `QGeisOfHlN` |
| SH-01s2 | Lobby — demo paused (desktop)                 | 1440×900  | `BYBgi49p-E` |
| SH-01s3 | Lobby — workspace expired (desktop)           | 1440×900  | `R0JYv7k4l1` |
| SH-02s1 | Lobby — all demos busy (phone)                | 390×691   | `KPTDf-Ab3k` |
| SH-02s2 | Lobby — demo paused (phone)                   | 390×763   | `_8TRptVPcd` |
| SH-02s3 | Lobby — workspace expired (phone)             | 390×691   | `kd84x-49ov` |
| TR-01   | Lobby — four-stop tour outline (desktop)      | 1440×900  | `_2P1k9LZoy` |
| TR-02   | PRE — Maya "Your turn" (desktop)              | 1440×843  | `TNtG9Pr94k` |
| TR-03   | S2 — Jordan checklist pending (desktop)       | 1440×1161 | `VM0qdzKQBT` |
| TR-04   | S3 — note-neutral reveal (desktop)            | 1440×1051 | `sDGlYksMYx` |
| TR-05   | S4 — Paul receipt (desktop)                   | 1440×1353 | `rwjPjwFzB1` |
| TR-06   | S2 — Jordan-first blocked (desktop)           | 1440×939  | `L14IilFfqm` |
| TR-07   | S4 — missing note next step (desktop)         | 1440×1353 | `dCJ8L5Zf4K` |
| TR-08   | FREE — DemoBar Resume tour (desktop)          | 1440×980  | `h7YeNTWpbR` |
| TR-09   | OFF_SCRIPT — closed ticket recovery (desktop) | 1440×1020 | `bxuUNENoDj` |
| TR-10   | PRE — Your turn (phone)                       | 390×1211  | `SLjepRDf2S` |
| TR-11   | S3 — reveal in Arabic (RTL, phone)            | 390×1762  | `qfbXK4yihR` |
| TR-12   | S4 — Paul receipt (phone)                     | 390×2101  | `dg_SokcILq` |

**Tour refinement frames (`TR-01`–`TR-12`, Draft).** All twelve frames are Draft and the new copy is draft pending owner copy/frame approval before shipping; no Doop edits were made in the implementation slice. They map to the implemented panels and states: `TR-01` → four-stop lobby outline (`Demo.lobby.outline.stop1`–`stop4`; header, CTA, `AccessLedger`, proof strip and footer otherwise unchanged); `TR-02`/`TR-10` → `PreGuide` (`TourGuide` after `h1`, quiet Skip and quiet "Reply below" anchor, no primary Continue); `TR-03` → `Step2Guide` pending checklist (`DoneStep` pending/status words, Continue disabled until 3/3); `TR-06` → `Step2Guide` Jordan-first blocked (`blockedByMaya` copy and mission switch back to Maya); `TR-04`/`TR-11` → `Step3Reveal` (`RevealCard` note-neutral copy, facts, proof links and quiet Skip, same state when Jordan skipped the note); `TR-05`/`TR-12` → `Step4Guide` ready receipt (three source-labelled `EvidenceRow` rows, `Open ticket history`, `Explore freely`); `TR-07` → `Step4Guide` missing-note next step (`missingEvidence` guidance, missing row "Not added yet"/Pending); `TR-08` → `FREE` with the DemoBar's optional quiet `Resume tour` rendered only where a step applies; `TR-09` → `RecoveryPanel` `OFF_SCRIPT` closed-ticket recovery with `RecoveryActions` Reset/Exit confirmations. Deliberate differences from the frames: `TR-10`–`TR-12` use frame-local phone guide/header/receipt panels because the baked Doop components lacked phone variants, while the implementation ships responsive `TourGuide`, `EvidenceRow`, headers and guide panels; `TR-11` is built frame-locally for Arabic/RTL because baked showcase components take no localized/RTL props, while the implementation ships real Arabic `Demo` copy, logical RTL properties and `<bdi>` isolation; the Doop `DemoBar` component gained an optional `resume: hidden|visible = hidden` prop for `TR-08`, while the implementation's `canResume` shows the quiet Resume action only for the assignment-bound FREE cookie on an applicable route/persona; and RevealCard proof links in the implementation are pinned to commit `eacc10c` (verified logged-out HTTP 200, not `blob/main`).

**Composition.** The lobby (`SH-01`/`SH-02`) renders on `/` for visitors and on explicit `/demo` only when `DEMO_ENABLED=1`, with one primary POST CTA "Take the 90-second tour" posting to `/demo/api/start`, the real destination links, a four-stop ordered tour outline (`TR-01`) and phone navigation; unavailable states use the approved `StateSurface` variants (`SH-01s1`–`s3`, `SH-02s1`–`s3`) and no queue. All lobby states share `LobbyShell`: the header holds the brand, project-links navigation (Architecture, Tests, ADRs, Design system), a hairline divider when the switcher or Sign in link is visible, the product `LocaleSwitcher` when `I18N_ARABIC_ENABLED` is on, and a same-tab Sign in link when `DEMO_SIGN_IN_URL` resolves (hidden when unset; the ADR-0036 release configuration sets production `/login` after redeploy, while the current production deployment still has it unset; the validator accepts same-origin hosted destinations such as `/login` or a same-origin absolute `https`; invalid values fail closed at build/start per [SPEC §17](SPEC.md#17-environment-and-deployment)); the footer holds the tagline, project links on phone and "View source". At desktop (`>900px`) project links sit in the header and the footer keeps only tagline + source. At phone (`<=900px`, verified at 390 and 320) the header is one flex-wrap row of brand + switcher + compact Sign in, and the project-links navigation moves to the footer in order tagline → project links (44 px targets, wrapping) → View source. That phone placement deliberately differs from the `SH-02` mockup; exactly one accessible project-nav copy renders per breakpoint (`display: none` on the inactive copy) and DOM order matches visual order. Sign in copy is "Sign in to Tcktr" on desktop and short "Sign in" with accessible name "Sign in to Tcktr" on phone (Arabic "تسجيل الدخول إلى Tcktr" / "تسجيل الدخول", "Tcktr" direction-isolated, arrow `aria-hidden` and RTL-mirrored). On the demo workspace routes `/demo/o/[orgSlug]/...` the tour layers inline after `h1` in DOM and visual order (no CSS `order`): `DemoBar` above the product header; `TourGuide` with `DoneStep` checklist or `EvidenceRow` evidence for PRE and steps 1, 2 and 4; `RevealCard` with `RevealFact` items and `ProofItem` links for step 3; `RecoveryPanel` for `OFF_SCRIPT`; `AccessLedger`/`AccessLedgerRow`; and `DemoReplyComposer` for the uploads-off reply surface with its hidden `tk-area-error` target. `DemoBar` Reset/Exit open `ConfirmDialog` (the `AlertDialog` primitive) with background `inert`/`aria-hidden`; phone ribbon wraps to two rows with 44 px targets and shows quiet Resume tour only where a step applies.

**Components.** Doop code metadata matches these files under `components/showcase/`:

- `components/showcase/demo-bar.tsx` — `DemoBar` (persona toggle with `aria-pressed`, time `<time datetime>`, Reset/Exit confirmations, optional quiet Resume tour only when `canResume`)
- `components/showcase/tour-guide.tsx` — `TourGuide` (step bars, aside/checklist/action slots; focusable h2 panel title and one optional polite status)
- `components/showcase/reveal-card.tsx` — `RevealCard` (note-neutral step-3 explanation, facts grid, commit-pinned proof links, primary action and quiet aside)
- `components/showcase/access-ledger.tsx` / `access-ledger-row.tsx` — `AccessLedger` / `AccessLedgerRow` (what each persona sees, withheld rows)
- `components/showcase/demo-reply-composer.tsx` — `DemoReplyComposer` (uploads off, hidden `tk-area-error`, phone helper above full-width Send)
- `components/showcase/done-step.tsx` — `DoneStep` (checklist row with done/pending ticking, visible status word and ARIA label)
- `components/showcase/evidence-row.tsx` — `EvidenceRow` (source/detail/when list item; responsive stack on phone)
- `components/showcase/reveal-fact.tsx` — `RevealFact` (label/value fact)
- `components/showcase/tour-stop.tsx` — `TourStop` (ordered tour outline number/lead/strong/tail)
- `components/showcase/proof-item.tsx` — `ProofItem` (proof link title/body)

Tour panels and controls live in `features/demo/components/guide-panels.tsx` (`PreGuide`, `Step1Guide`, `Step2Guide`, `Step3Reveal`, `Step4Guide`, `RecoveryPanel`) and `features/demo/components/{tour-switch-button,tour-mode-button,tour-focus,recovery-actions}.tsx`.

**Cast and fixture.** The dedicated Showcase dataset is **Harbour Supply** (`harbour-supply` when free, otherwise the assignment-derived fallback slug), distinct from canonical Northwind: **Maya Chen** (customer, `MC`), **Jordan Blake** (agent, `JB`) and **Paul Novak** (owner, `PN`). The reviewed 10-ticket baseline has Open 4, In progress 2, Waiting for customer 1, Resolved 2, Closed 1; priorities Urgent 1, High 2, Normal 5, Low 2; assignees after the mission Paul Novak 1, Unassigned 3, Jordan 6. Mission ticket **TCK-1046 “Refund missing from February invoice”** starts Open/Normal with Maya's initial request and Jordan's existing public reply; the mission adds Jordan's self-assignment, public reply and internal note. Dashboard preview rows are TCK-1052, TCK-1051, TCK-1039 and TCK-1035; the fixture seeds valid audit events, 3 unread notifications, 0 attachment objects and 0 rate-limit counters.

**Doop product path drift.** Product component metadata on the canvas still names paths that do not exist in this repository (`components/app/app-header.tsx`, `components/app/customer-header.tsx`, `components/app/back-link.tsx`, `components/app/staff-sidebar.tsx`, `components/app/sidebar-nav-item.tsx`, `components/tickets/*`, `components/notifications/*`, `components/ui/state-surface.tsx`). Use the actual repository paths documented in the sheets above (for example `components/shared/customer-header.tsx`, `components/shared/app-header.tsx`, `components/shared/sidebar-nav.tsx`, `features/*/components/*`, `components/shared/state-surface.tsx`) and do not recreate the obsolete paths. The `components/showcase/*.tsx` paths match the repository.

**Code-time.** Dedicated `/demo` routes (`/demo`, `/demo/o/[orgSlug]/...`, `/demo/api/...`) are used with no modal tour or mock UI; real `/o/...` routes carry no demo layer. All provisioning/switch/reset/exit and tour-mode actions are same-origin POST-only with `Cache-Control: no-store`; start is never triggered by a page load, redirect or link preview. Demo auth uses only the demo-named cookie; legacy default cookies are classified and cleared/migrated per [SPEC §5.1](SPEC.md#51-showcase-demo-identity-sessions-and-routes--baseline--adr-0035), and demo exit clears only demo cookies/chunks/tour/assignment. `DemoBar` time and its ISO 8601 `datetime` stay in sync, persona buttons expose `aria-pressed`, and Reset/Exit confirmations use `AlertDialog` with background `inert`/`aria-hidden`. Tour state is derived server-side from the real mission ticket, messages and audit rows in the single precedence `EXPIRED > FREE > OFF_SCRIPT > earned/incomplete step guidance`; step 3 is note-neutral with no internal-note probe, and step 4 requires real source-labelled evidence rows (assignment event, public reply message, internal-note message) or shows next-step guidance instead of inventing a row. `Skip tour`/`Explore freely` set the assignment-bound HttpOnly tour-free cookie via the same-origin mode action and reload the same page; `Resume tour` clears only that cookie and is shown by the DemoBar only where a step applies; Reset/Exit clear the cookie; stale/mismatched tour cookies are cleared lazily via the validated `clearStaleDemoTourCookieAction` and a mount-only client effect; `?tour=free` is a one-page override. Demo notification requests for a foreign/invisible notification or foreign `organizationId` fail (`403`/forbidden) rather than succeeding. Expiry counts down from server-supplied remaining time, announces once, disables guide/bar actions and redirects once to `/demo?demo=expired`; server mutations reject expired assignments. Mission switches use the allowlisted `intent=mission` landing (Maya/Jordan mission ticket, Paul owner dashboard, safe fallback for a missing ticket) and may pass the presentation-only `?tour=continue` focus hint, which the client strips. Guide and recovery panels render after `h1` in DOM and visual order; headings are focusable and in-place step changes announce politely; proof links are pinned to commit `eacc10c` and verified logged-out; Arabic/RTL copy uses real translations, logical properties and `<bdi>` isolation. Demo uploads are permanently denied at the application, database and Storage boundaries with no toggle; upload affordances are hidden and show "Attachments are off in the demo." while real uploads continue. With `DEMO_ENABLED` off, `/` sends visitors to `/login` (real sessions to `/organisations`), `/demo*` is not-found and real routes are unchanged. The lobby Sign in link is a same-tab link with no popup, `target` or `/demo/api/*` request; an unset `DEMO_SIGN_IN_URL` hides it. Language switching reuses the existing `LocaleSwitcher` cookie/action, reloads the current lobby URL with its query string intact (for example `?demo=busy`) and creates or resets no demo assignment/session/cookie; flag-off hides the switcher and renders English despite a saved Arabic cookie. Busy, paused and expired lobby states use `StateSurface` with no queue and share the same `LobbyShell` header/footer and responsive navigation placement as the active lobby.

**Read also.** [FLOWS §6.2](FLOWS.md#62-showcase-surfaces) and [§8.8](FLOWS.md#88-showcase-tour); [SPEC §17.1](SPEC.md#171-showcase-tour-guide-and-cookie-contract); [DESIGN](DESIGN.md) tokens and `StateSurface`; [ADR-0030](adr/0030-showcase-sandbox-lifecycle.md); [ADR-0035](adr/0035-showcase-isolation-and-security-hardening.md); [portfolio showcase plan](plans/portfolio-showcase.md); [tour refinement plan](plans/showcase-tour-refinement.md).
