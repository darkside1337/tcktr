---
version: alpha
name: Atlas
description: A slate, signal-coloured design system for Tcktr's multi-tenant helpdesk. Dark is the product default; a light reading is available.
---

## Overview

Atlas is the adopted visual language for Tcktr, a multi-tenant helpdesk used by small support teams and their customers. It is a **slate system**: a neutral black, white or gray canvas carrying a single saturated ultramarine action, with colour otherwise reserved for foreground signals — links, focus, progress, error and status dots.

The personality is calm, precise and utilitarian. Staff live in a queue and a conversation for a whole shift, so the interface must stay quiet under repetition: 56px rows, 36px controls, 24px panel padding and no decoration that competes with triage. Customers see one calm column with no queue, no priority vocabulary and no staff chrome.

Two readings share one structure. **Slate** is the default: an almost-black `#101010` canvas with lifted accents. **Slate Light** is enabled by adding the `light` class to `<html>`; it keeps the same ultramarine fill, radii, type and spacing, and swaps only the canvas polarity and the accent values tuned for paper. The person chooses the reading once, in the Appearance section of their account (P-19); there is no media query, no operating-system preference, and no second design language.

Three rules hold in both readings:

- **Neutral canvas, coloured foreground.** No surface is tinted, no gradient is used, and chroma appears only in text, icons, borders that carry state, and the primary fill.
- **Structure is a 1px line.** Depth is a gray step on the surface stack, never a shadow.
- **State is never colour-only.** Every status and priority carries a text label and a glyph; the dot is redundant.

## Colors

The palette has four neutral steps and four foreground signals. Neutrals build the page; signals mark action and state.

- **Canvas and surfaces.** `background` is the page itself, `surface` is paper (panels, rows, dialogs), and `surface-container` is an inset (rails, chips, notes, table headers). A dialog is a surface panel on a scrim, not a floating card.
- **Lines.** `border` is a 1px hairline for dividers and may be decorative. `control` is the stronger 1px boundary a person must see and target; inputs use control, never the hairline.
- **Ink.** `on-surface` is body and heading ink. `on-surface-variant` is supporting copy, metadata and captions. `disabled` is for disabled labels only and is never enabled text.
- **Action.** `primary` is the only saturated fill in the system, carrying a `#ffffff` label at **6.68:1**. It appears once per screen; every other action is outline or ghost.
- **State.** `success`, `error` and `focus` are foreground colours. Focus is a 2px ring in the reading's cobalt. Status and priority tokens are dot colours; they are always paired with a glyph and a label.
- **Contrast.** Ink on the dark canvas is **17.45:1**; ink on the light canvas is **17.63:1**; smoke on an inset is **6.98:1** in dark and **5.71:1** in light. Control lines and focus rings clear 3:1 against every surface they sit on.

Dark is the product default: the dark values are the design, and the light values are the alternate reading. The light reading is selected with `<html class="light">`, which remaps every semantic token without changing a component's shape or spacing. The class is set from the reading the person chose at P-19 and is remembered in that browser; nothing else sets it.

The role names are the normative vocabulary and are exposed as utilities (`bg-surface`, `text-on-surface`, `border-control`, `text-disabled`, `text-error`, `outline-focus`). The primitives also consume shadcn-compatible aliases that resolve to the same values: `surface` = `card`, `surface-container` = `muted`, `on-surface` = `foreground`, `on-surface-variant` = `muted-foreground`, `control` = `input`, `error` = `destructive`, `focus` = `ring`.

```yaml
colors:
  primary: "#2447e8"
  on-primary: "#ffffff"
  primary-hover: "#1d3ac4"
  light:
    background: "#f7f7f7"
    surface: "#ffffff"
    surface-container: "#ededed"
    secondary: "#ededed"
    border: "#dcdcdc"
    control: "#767676"
    on-surface: "#111111"
    on-surface-variant: "#5c5c5c"
    disabled: "#6e6e6e"
    success: "#116b33"
    focus: "#1d3ac4"
    error: "#b91c1c"
    status-open: "#1d3ac4"
    status-in-progress: "#116b33"
    status-waiting-for-customer: "#1d3ac4"
    status-resolved: "#116b33"
    status-closed: "#6e6e6e"
    priority-low: "#5c5c5c"
    priority-normal: "#111111"
    priority-high: "#111111"
    priority-urgent: "#b91c1c"
  dark:
    background: "#101010"
    surface: "#1c1c1c"
    surface-container: "#262626"
    secondary: "#262626"
    border: "#3a3a3a"
    control: "#8f8f8f"
    on-surface: "#f5f5f5"
    on-surface-variant: "#b0b0b0"
    disabled: "#969696"
    success: "#4ade80"
    focus: "#8fabff"
    error: "#fb7185"
    status-open: "#8fabff"
    status-in-progress: "#4ade80"
    status-waiting-for-customer: "#8fabff"
    status-resolved: "#4ade80"
    status-closed: "#8f8f8f"
    priority-low: "#b0b0b0"
    priority-normal: "#f5f5f5"
    priority-high: "#f5f5f5"
    priority-urgent: "#fb7185"
```

`secondary` is the system's neutral control surface: `{colors.dark.secondary}` in the default dark reading, swapped to `{colors.light.secondary}` on light paper. `primary-hover` is the pressed-down shade of the one saturated fill; the label stays white.

## Typography

One typeface, **Sen**, carries every role. Normal tracking is used at every size — no optical tracking, no letter-spacing, including 13px captions and 36px display. Four weights exist (400, 500, 600, 700), but a screen uses at most three. The only lettering outside Sen is the brand wordmark, which is outlined asset art rather than UI type (see [Logo](#logo)).

- **Display** (36/44, 600) is reserved for a rare full-page state such as a refusal screen. Product screens never shout.
- **Heading** (22/30, 600) is a screen title, a dialog title or a ticket subject.
- **Lead** (19/30, 400) is one opening sentence, never a paragraph.
- **Body** (16/1.65, 400) carries conversation, prose and values. UI rows use the tighter 1.5 leading through the same 16px size.
- **Caption** (13/20, 400) is metadata, chips, table cells and button labels.
- **Label** (13/20, 500) is the same size with medium weight for field labels and control text.

```yaml
typography:
  display:
    fontFamily: Sen
    fontSize: 36px
    fontWeight: 600
    lineHeight: 44px
  heading:
    fontFamily: Sen
    fontSize: 22px
    fontWeight: 600
    lineHeight: 30px
  lead:
    fontFamily: Sen
    fontSize: 19px
    fontWeight: 400
    lineHeight: 30px
  body:
    fontFamily: Sen
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.65
  caption:
    fontFamily: Sen
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
  label:
    fontFamily: Sen
    fontSize: 13px
    fontWeight: 500
    lineHeight: 20px
```

**Arabic typography (ADR-0025).** Arabic content uses **IBM Plex Sans Arabic** (400/500/600/700, `arabic` subset, `preload: false`) applied only under `:lang(ar)`; Sen remains the Latin face and the English tokens above are unchanged. The `:lang(ar)` custom properties live in [globals.css](../app/globals.css): `--font-app-sans` (the Arabic stack), `--arabic-leading-body: 1.75`, `--arabic-leading-heading: 36px`, `--arabic-leading-display: 52px`, `--arabic-leading-lead: 34px` and `--arabic-leading-caption: 22px`. These values are provisional until slice 1 re-confirms them visually with real keys. Scoping is the nearest `:lang(ar)`, never `html[lang="ar"] *`, so English islands keep English typography: `/design-system` is an English/LTR island that carries the Arabic typography specimen. Fixed-height rows (queue 56px, nav 36px, admin 64px) must not clip Arabic text.

## Layout

The staff shell is a 1440px frame with a 200px sidebar and a 1240px main column (1176px content measure with 32px gutters). The 200px sidebar belongs to that product staff shell only; the `/design-system` reference page deliberately has no page sidebar. 56px queue rows and 36px controls keep a real queue on one screen without shrinking type. A 4px base raises every gap: 8px inside a control cluster, 16px between cells, 24px inside a panel and 32–48px between regions.

Spacing is deliberately generous rather than dense. Panels are separated by the canvas, not by shadows, and a context rail is 280px wide so the conversation keeps its measure. At 320px the columns drop, rows stack and the composer stays inline; no page scrolls horizontally.

**Admin tables (P-13, P-14, P-17).** Members, invitations and audit share one six-column grid, set per table as `--admin-grid: minmax(0, 1fr) 148px 132px 112px 128px 56px`: the record cell first, four fixed information columns, then a 56px trailing action cell. The panel is 1176px at 1440 (1440 − 200 rail − 2×32 padding). The header is 40px in caption weight 600 on `surface-container` with a hairline below; rows are 64px with a hairline divider and 16px column gaps. Member headers read Member / Role / Status / Added / Last active / (empty); invitation headers read Recipient / Role / Status / Sent / Expires / (empty). Status is text, never colour alone: Active uses `success`, Suspended `error`, Removed `disabled`, and Deleted (`deleted_user`) `disabled` with the display name `Deleted User`; Pending uses `on-surface-variant`, Expired and Revoked `disabled`. A deleted member row carries no action cell and no restore note. No new design system or component family is introduced for member and account screens: they reuse the admin tables, `AvatarField`, `MembershipRow`, `ThemeToggle`, `AlertDialog`, `RowMenu`, `SettingsSection` and `AuthShell`. At 900px and below the table becomes stacked record cards with no header row.

```yaml
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  row: 56px
  control: 36px
  panel: 24px
```

## Elevation & Depth

There is no shadow, glow or blur anywhere in the system. Depth is a step on the surface stack: `background` → `surface` → `surface-container`, separated by a 1px hairline in `border`. If two surfaces share a value, the boundary has failed and one step must move.

A dialog is a `surface` panel on a scrim: `rgb(0 0 0 / 0.6)` in dark and `rgb(17 17 17 / 0.45)` in light. The scrim is flat; it does not blur what is behind it. Two widths: 520 for a form dialog and 440 for a confirmation. Popovers and menus sit on `surface` with the same 1px border and the same 12px radius as a card.

## Shapes

Three radii, each with one job. **Surface** (12px) is for panels, cards, dialogs, rails and table containers. **Inline** (6px) is for anything that sits inside a line — inputs, selects, textareas, checkboxes and inline code. **Pill** (9999px) is for buttons, chips, status badges, tags and avatars.

Corners are never mixed inside one view: a pill button does not sit in a square dialog, and a 6px input does not sit in a 9999px panel. Borders are 1px; a 2px stroke is reserved for the focus ring.

```yaml
rounded:
  inline: 6px
  surface: 12px
  pill: 9999px
```

## Motion & Micro-interaction

Motion is quick and understated. Colour, border and background state changes land in 150ms on a decelerating curve, so hover and focus feel immediate. A 240ms surface transition (`surface-enter`) is defined for panels and notices, but no entrance animation ships today: the token is reserved for a surface that enters, not applied on first paint. The spinner turns at 1000ms linear and exists only while a request is in flight.

Nothing loops for decoration and nothing moves on first paint. The focus ring is drawn immediately, never faded in. Status, error and focus never depend on motion to be perceived.

Under `prefers-reduced-motion: reduce`, durations collapse to 0.01ms and iteration count to 1. The spinner becomes a static ring and the skeleton a static band. Transform and entrance animation are not used at all.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  spinner:
    duration: 1000ms
    delay: 0ms
    timingFunction: linear
```

## Voice & Content Strategy

- **Tone of voice:** Calm, precise and plain. Write like a competent colleague: short sentences, no exclamation marks, no marketing hyperbole and no apology for a system that is working.
- **Capitalisation:** Sentence case everywhere — headings, buttons, form labels, menu items and table headers. Only proper names, ticket keys (`TCK-1042`) and the product name are capitalised differently. A ticket key renders as `TCK-<number>`, the number being the per-organisation sequence; the URL carries the bare number.
- **Spelling:** British English. Use "organisation", "prioritise", "behaviour" and "colour" in interface copy, matching the product's domain language.
- **Terminology:** A **ticket** has a **subject**, a **conversation**, **replies**, **internal notes**, a **status**, a **priority** and an **assignee**. Staff work a **queue**; a person is a **member**. Never call a ticket a "case", "issue" or "project".
- **Button and action labels:** Name the outcome with a verb phrase — "Send reply", "Change status", "Invite member", "Suspend member". Never use "OK", "Submit" or "Yes".
- **Empty states:** State the cause and offer the next useful action. "No tickets match these filters" gets "Clear filters"; "No invitations yet" gets "Create invitation". Never reuse no-data copy for a filtered-empty state.
- **Errors and confirmations:** Say what failed, whether anything was saved, and the specific next action. A destructive confirmation names the consequence and what is retained before the person confirms. Confirm in place after success; never rely on a transient toast for an irreversible action.
- **Numbers and time:** Use relative time in conversation ("12 minutes ago") with the absolute value available on focus or in the accessible name. Dates in tables use `YYYY-MM-DD` or `12 Dec 2026` consistently, and numeric values are separated from units with a space.

## Components

The component vocabulary is built from the tokens above. Buttons are pills with a 36px default height; inputs and selects are 6px inline shapes with a 1px `control` boundary; cards and dialogs are 12px surface panels with a 1px `border` and 24px padding; queue rows are 56px with a hairline divider between them.

A control is 36px tall at fine pointers. At `pointer: coarse` it keeps that 36px visual and gains a 44px target through padding or a pseudo-element, so desktop density and touch comfort are both true. Never infer pointer type from viewport width.

Two-polarity convention: the unsuffixed component tokens describe the **default dark reading**. Every `{colors.dark.*}` reference below has a same-named `{colors.light.*}` counterpart, and the `-light` components show the roles that only exist in the light reading. Components do not change shape, type, radius or spacing between readings; only the referenced colour changes. The canvas documents the dark reading as the design and carries five light composites (P-01, P-08, P-09, P-13 and P-19) as the reading's proof; light is a token derivation on the root, never a copied dark frame.

The fourteen core components are `button-primary`, `button-primary-hover`, `button-secondary`, `button-ghost`, `button-destructive`, `input`, `textarea`, `select`, `checkbox`, `chip`, `card`, `dialog`, `queue-row` and `sidebar-nav`. The remaining entries document the one-job roles that make the system complete: page shell, separators, control outlines, disabled controls, focus rings, notices, status dots and priority labels. The screen-level primitives that compose these pieces into a screen are defined under [Screen-level primitives](#screen-level-primitives).

**Appearance.** `ThemeToggle` is the one control that changes the reading: a 36px group of two options on the `control` boundary with the 6px inline radius, each a glyph and a written word — crescent Dark, sun Light. The selected option takes the `secondary` fill and a semibold label, so the state is never colour alone; the unselected option is `on-surface-variant`. It sits in a single `SettingsSection` titled Appearance on P-19, applies at once and has no Save. Dark is the default, the choice is remembered in the browser rather than on the account or the organisation, and the reading never follows the operating system (implemented per shadcn's [Next.js dark-mode guide](https://ui.shadcn.com/docs/dark-mode/next.md)).

**Language.** `LocaleSwitcher` is the one control that changes the interface language: a two-option native radio group on the `control` boundary with the 6px inline radius, each option an endonym written in its own language — English (`lang="en"`) and العربية (`lang="ar"`) — so a label is always pronounced in the language it names. The selected option takes the `secondary` fill and a semibold label; the unselected option is `on-surface-variant`; while a choice is pending both options are disabled and the group is `aria-busy`. It is `w-fit` with 44px coarse targets like `ThemeToggle`, sits in a single `SettingsSection` titled Language on P-19 and in the auth shell's action slot on P-01, applies at once with no Save, and renders only when the server flag enables Arabic. The choice is remembered in the browser cookie, never on the account or the organisation, and a switch reloads the current URL.

**Notices.** `InlineNotice` carries three tones. `error` is a blocking run-in sentence in error ink with no panel and `role="alert"`; `warning` is a quiet neutral notice and `success` confirms an action in place, both on a `surface-container` panel with the 12px surface radius and 8px/16px padding and `role="status"`. The panel treatment and an `action` slot are available on any tone without changing its role: a panelled notice takes the `surface-container` fill and renders its action below the body — the reply stale-conflict panel carries the screen's one solid primary there. A warning panel glyphs the triangle in muted ink.

**Held actions.** The `held` `Button` variant is the muted treatment for a primary action that must wait — a held `Send reply` on reply conflict or while uploading, a held `Submit request` while uploading: transparent fill, `control` border and `on-surface-variant` ink, staying muted when disabled, never taking the primary fill and never changing its label. Ordinary disabled controls keep the `button-disabled` surface treatment.

**Notifications.** `NotificationPanel` is the bell's surface: a 380px popover on `surface` with the 12px radius and 1px border and no scrim at wide width, and a full-height sheet with a close control on a phone. `NotificationItem` is one alert: a 64px link row with the type glyph, the organisation and relative time in caption, and the title; unread adds a dot in focus ink and a medium title, read drops the dot and mutes the title, so the difference is never colour alone. The panel's header carries the count and "Mark all as read"; the list is one landmark, Escape closes the panel and focus returns to the bell.

**Loading.** First load is one recipe, not a component per screen: the real shell, page header, toolbar and table header stay, placeholder rows hold the real row height, and static skeleton bands on `surface-container` fill them. The results region carries `aria-busy="true"` and one visually hidden polite line announces the load; no spinner, pulsing band or second announcement appears, and skeleton bands never carry text.

**Confirmation dialogs.** A confirmation is one step through `AlertDialog`: a Cancel ghost and a confirm labelled verb plus object. Plain confirmation covers recoverable or renaming actions — a slug change, suspend, remove, reactivate, resend or revoke. The destructive tone is reserved for actions that end access: suspend, remove and revoke; a slug change and reactivation stay primary. Typed confirmation is kept for irreversible identity deletion only (P-20); the action list and its consequences belong to [FLOWS §2.3](FLOWS.md#23-confirmation-tiers) and are not restated here. The body names the consequence and what is retained, never a blanket "Are you sure?", and saving settings never opens a dialog.

```yaml
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.dark.secondary}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  button-secondary-light:
    backgroundColor: "{colors.light.secondary}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  button-ghost:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  button-destructive:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.error}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  input:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.inline}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  textarea:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.inline}"
    padding: "{spacing.md}"
  select:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.inline}"
    height: "{spacing.control}"
    padding: "{spacing.md}"
  checkbox:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    rounded: "{rounded.inline}"
    size: "{spacing.md}"
  chip:
    backgroundColor: "{colors.dark.surface-container}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    height: "{spacing.lg}"
    padding: "{spacing.sm}"
  card:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "{spacing.panel}"
  dialog:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "{spacing.panel}"
  queue-row:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface-variant}"
    typography: "{typography.caption}"
    height: "{spacing.row}"
    padding: "{spacing.md}"
  sidebar-nav:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.caption}"
    padding: "{spacing.sm}"
  app-shell:
    backgroundColor: "{colors.dark.background}"
    textColor: "{colors.dark.on-surface}"
    typography: "{typography.body}"
  separator:
    backgroundColor: "{colors.dark.border}"
    height: 1px
  control-outline:
    backgroundColor: "{colors.dark.control}"
    height: 1px
  button-disabled:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.disabled}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
  focus-ring:
    backgroundColor: "{colors.dark.focus}"
    height: 2px
  success-notice:
    backgroundColor: "{colors.dark.surface-container}"
    textColor: "{colors.dark.success}"
    typography: "{typography.body}"
    rounded: "{rounded.surface}"
    padding: "{spacing.sm} {spacing.md}"
  status-dot-open:
    backgroundColor: "{colors.dark.status-open}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-in-progress:
    backgroundColor: "{colors.dark.status-in-progress}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-waiting-for-customer:
    backgroundColor: "{colors.dark.status-waiting-for-customer}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-resolved:
    backgroundColor: "{colors.dark.status-resolved}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-closed:
    backgroundColor: "{colors.dark.status-closed}"
    rounded: "{rounded.pill}"
    size: 6px
  priority-low:
    textColor: "{colors.dark.priority-low}"
    typography: "{typography.label}"
  priority-normal:
    textColor: "{colors.dark.priority-normal}"
    typography: "{typography.label}"
  priority-high:
    textColor: "{colors.dark.priority-high}"
    typography: "{typography.label}"
  priority-urgent:
    textColor: "{colors.dark.priority-urgent}"
    typography: "{typography.label}"
  app-shell-light:
    backgroundColor: "{colors.light.background}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.body}"
  queue-row-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.on-surface-variant}"
    typography: "{typography.caption}"
    height: "{spacing.row}"
    padding: "{spacing.md}"
  chip-light:
    backgroundColor: "{colors.light.surface-container}"
    textColor: "{colors.light.on-surface}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    height: "{spacing.lg}"
  separator-light:
    backgroundColor: "{colors.light.border}"
    height: 1px
  control-outline-light:
    backgroundColor: "{colors.light.control}"
    height: 1px
  button-destructive-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.error}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
  button-disabled-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.disabled}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "{spacing.control}"
  focus-ring-light:
    backgroundColor: "{colors.light.focus}"
    height: 2px
  success-notice-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.success}"
    typography: "{typography.caption}"
    rounded: "{rounded.inline}"
    padding: "{spacing.md}"
  status-dot-open-light:
    backgroundColor: "{colors.light.status-open}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-in-progress-light:
    backgroundColor: "{colors.light.status-in-progress}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-waiting-for-customer-light:
    backgroundColor: "{colors.light.status-waiting-for-customer}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-resolved-light:
    backgroundColor: "{colors.light.status-resolved}"
    rounded: "{rounded.pill}"
    size: 6px
  status-dot-closed-light:
    backgroundColor: "{colors.light.status-closed}"
    rounded: "{rounded.pill}"
    size: 6px
  priority-low-light:
    textColor: "{colors.light.priority-low}"
    typography: "{typography.label}"
  priority-normal-light:
    textColor: "{colors.light.priority-normal}"
    typography: "{typography.label}"
  priority-high-light:
    textColor: "{colors.light.priority-high}"
    typography: "{typography.label}"
  priority-urgent-light:
    textColor: "{colors.light.priority-urgent}"
    typography: "{typography.label}"
```

Notes that the tokens cannot express: every control has a visible 2px focus ring at 2px offset; the chip is neutral with a hairline; the status pill (`StatusBadge`) is transparent with no border or fill in both shells — a 6px status dot before the word, the word in the status colour; the internal-note surface is `surface-container` with the lock glyph inline before the author (no avatar lane) and the meta "Only staff can see this" ("Staff only" on a phone); and the priority indicator is a glyph plus a word — Low chevron-down, Normal dash and High chevron-up in neutral ink, and Urgent a filled circle in the urgent colour.

The single documented exception to the ultramarine-fill rule is the Google sign-in button: Google's official white button with the real multicolour G mark, never recoloured or restyled to Atlas. It appears only on the sign-in screen ([P-01](FLOWS.md#5-screen-inventory)).

### Screen-level primitives

The core components and one-job roles above are the vocabulary; these are the named compositions a screen is built from. Each is a contract, not a code symbol, and each uses only the tokens already defined.

- `AuthShell` — the full-page auth frame: `background` canvas with no header or rail, the decorative lockup at 22px and a footer slot; a 400px card column, or 560px for account routes.
- `AuthCard` — the 12px `surface` panel with a 1px `border` and 24px padding holding the `h1`, the lead and one action; on auth screens the card is the page.
- `GoogleButton` — Google's official white button with the multicolour G mark, never recoloured to Atlas; the one exception to the ultramarine fill and the only action on sign-in.
- `InviteDetails` — the facts panel of organisation, role and invited address, each a caption label over its value on `surface-container`.
- `AccountLine` — the signed-in identity line: monogram avatar, name and address, with a `QuietAction` to sign in, switch account or sign out.
- `OrgPickerRow` — a 56px `surface` row with the organisation monogram, name and role, the whole row one link, lifting to `surface-container` on hover.
- `QueueRow` — the staff queue row: 56px desktop and 72px at 390, one anchor carrying subject, ticket key, `StatusBadge`, priority, assignee (the display name, `Unassigned` when null) and activity, a hairline divider between rows and no column header; the P-16 queue previews reuse it.
- `StatusBadge` — the dot+word status pill used in both shells: transparent with no border or fill, a 6px dot in the status colour before the word and the word set in that colour. Staff wording ("Waiting for customer") and customer wording ("Waiting for you") both render through it; the dot is redundant to the word.
- `FilterSelect` — a 36px inline `select` with a `control` boundary for one preset filter; at 390 it collapses into a sheet.
- `SearchField` — a 36px inline input with a leading search glyph and a clear action; the typed term lives in the URL.
- `RequestRow` — the customer list row: 56px desktop and 72px at 390, carrying subject, status and time, the whole row one link.
- `CustomerHeader` — the 56px full-bleed customer header with an 880 inner column, compact at 390, with no rail.
- `RailSection` — one 278px block in the ticket rail: a caption heading, its read-only value and one quiet action (`Change`, or `Close ticket` beneath Status at `resolved`), on `surface`. The Requester value is an initials avatar, the name and a trailing request count; the framed email line is not rendered in code (profiles carry no email column, SPEC §8.1).
- `MessageEntry` — one message in the thread: a public entry carries a 32px avatar, author, relative time as `<time>`, the body at the 660px measure and flat attachment rows; an internal entry drops the avatar lane, puts the lock glyph inline before the author inside the `surface-container` bubble, and carries the meta "Only staff can see this" ("Staff only" on a phone) with no "Internal note" word in the entry.
- `TicketEventLine` — one ticket-history event in the thread: a direct `<li data-history-event={eventType} tabIndex={-1}>` child of the thread list, with no avatar lane, the actor label, the action phrase and a relative `<time>`; metadata-weight text on the thread surface, never a bubble or card. Staff read "created the ticket", the staff status and priority labels with their from/to values, "assigned the ticket to {name}" and "unassigned the ticket from {name}"; customers read "created the request", the customer status labels, and a generic "updated the ticket" for any event outside `ticket.created`/`ticket.status_changed`, never with assignee names. The actor reads the display name, "Deleted User" for a deleted or missing profile, or "System" for a system or null actor.
- `DetailSheet` — the phone and tablet panel that carries the ticket rail's summary and details: a right drawer at 834, a full-screen panel at 390, opened from that summary, with radiogroup tiles in Status→Priority→Assignee order and then Requester and Attachments.
- `TicketDetailsBody` — the contents of the Ticket details drawer and full-screen panel and of the wide rail: Assignee→Priority→Status in the rail, Status→Priority→Assignee in the sheet, then Requester and, when the ticket has any, Attachments as flat rows. No History section is rendered: ticket history is thread event lines only (`TicketEventLine`).
- `DetailChoice` — one 44px radiogroup tile in the ticket-details editors: a 2-column grid, checked as the `secondary` fill with a tick, disabled in the disabled ink and never submittable. Illegal status tiles render disabled under SPEC §10; priority tiles are disabled on a closed ticket.
- `TicketHead` — the customer ticket head band: back link, ticket key and `StatusBadge` on one line, subject as `h1`, and a single "Requested {date}" line. Its staff sibling is compact: a key line carrying the back link and the `Change status` slot, the subject beside the staff `StatusBadge`, and no Opened/Updated timestamps.
- `RequestComposer` — the pinned foot composer for customers: visible "Reply" label, "Write your message" placeholder, the limits line and quiet "Add attachment" sharing one footer line at wide widths, and a held-capable `Send reply`.
- `ReplyComposer` — the staff pinned composer: `Reply`/`Internal note` tabs, visible "Message" label and "Write your message" placeholder in each panel, quiet ghost "Attach file", held-capable "Send reply", and no `Cancel`.
- `AttachmentField` — the file input in two variants over one transport. `dropzone` (P-12): the "Attachments (optional)" label, limits plus types, a dashed zone with upload glyph, "Drop files here or choose files" and the secondary "Choose files" pill, drawn in the error treatment when a row is rejected and replaced by the list while uploading. `composer`: a quiet paperclip trigger, "Attach file" for staff and "Add attachment" for customers. Rows are flat hairline-divided rows — glyph, truncated name, right-aligned size and percentage, a determinate bar with "x of y" while uploading, "✓ Uploaded", a "Too large" tag for size only, and quiet `Remove` (retained while uploading so an upload can be aborted) and `Try again`.
- `AttachmentRow` — the flat full-width download row inside a message and in the rail/sheet Attachments section: file glyph, truncated name (full name in `title`), right-aligned size with no parentheses, download arrow, and a 44px target at coarse pointers. Its accessible name keeps the formatted size: "Download {name} {size}".
- `RequestHead` — the create-request head: `h1` "New request" plus its lead sentence. Attachment limits and types belong to the `AttachmentField` dropzone, not to this head.
- `MemberRow` — one 64px admin table row: member, role, status, added, last active and the action cell; a deleted member shows `Deleted User` and `Deleted` in `disabled` ink with no action cell.
- `RowMenu` — the trailing 56px action-cell trigger opening a menu of status-appropriate actions; a sheet at 390.
- `InvitationRow` — the invitation table row: recipient, role, status, sent, expires and the action cell.
- `CopyField` — the read-only one-time link field with a Copy action and `copied` feedback.
- `SettingsSection` — the 720px settings block: an `h2`, a short description, its fields and Save and Discard.
- `StatCard` — the dashboard count card: one `next/link` anchor over the whole card carrying the filter query, with the number, its label and `of {total} tickets` (singular `ticket` when the total is 1); all eleven cards, including `Assigned to you` and `Unassigned`, carry the total line.
- `AuditRow` — the 64px audit table row inside a `role="table"`: actor, action, target and relative time as `<time datetime>`. The actor reads the display name, `System` for a system or null actor or `Deleted User` for a deleted or missing profile; an invitation target reads `{email} · {Role label}` and links to P-14, while a membership target and the actor link to P-13. At 390 it stacks with its header labels kept in the accessibility tree, and a page holds a fixed eight rows at every width.
- `NotificationPanel` — the bell's 380px popover on `surface` with the 12px radius and 1px border, no scrim at wide width, a full-height sheet at 390.
- `NotificationItem` — one 64px alert link: type glyph, organisation and relative time in caption, and the title; unread adds a dot in focus ink.
- `AvatarField` — the profile photo control: the current avatar or initials, the "Upload photo" input, and "Remove" gated on a non-empty photo.
- `MembershipRow` — one active membership record: organisation, role and status, with hidden cell labels at 390.
- `StateSurface` — the page or inline state panel: 480px at page size with a 36/44 `h1`, or inline inside the shell, always a title, a cause and one exit.

### Logo

The logo is asset art, not type. The wordmark is outlined Inter with negative tracking, shipped as vectors in `public/brand`, and is never set in Sen; there is no separate logo typeface in the UI. The mark uses lagoon `#08BFA5` and navy `#0B1B35`, which are asset-only values and not UI tokens. Lagoon is never used for text — it measures 2.33:1 on white — and the reverse lockup swaps to white on dark surfaces. The reverse file is transparent art: it carries no plate or backing, so it must sit on a dark surface such as the app navy `#0B1B35` or the `#101010` canvas rather than composited on its own.

## Do's and Don'ts

- Do use `background` for the page and `surface` for the panels people read on; if two surfaces share a value, move one a step.
- Do keep the primary fill to one action per screen and let every other action be outline or ghost.
- Do give every status and priority a text label and a glyph before you give it a colour.
- Do use a 1px `control` line for anything a person must see and target, and reserve `border` for decorative dividers.
- Do let 56px rows, 24px panel padding and the surface stack carry hierarchy instead of a shadow.
- Do draw a 2px cobalt focus ring at 2px offset on every interactive element, in both readings.
- Do state the consequence before a destructive confirmation and confirm success in place afterwards.

- Don't tint a surface, add a gradient, or introduce a coloured panel inside a neutral shell.
- Don't use a coloured dot as the only difference between two statuses or priorities.
- Don't use the hairline as an input boundary; it is a divider, not a boundary.
- Don't add a shadow, glow, blur or floating card to create depth.
- Don't set letter-spacing, use a second typeface, or mix a pill control with a square panel.
- Don't put a light component inside the dark shell or a dark component inside the light one; the whole canvas shares one polarity.
- Don't give customers priority, assignee, internal notes, the queue or the staff sidebar.
