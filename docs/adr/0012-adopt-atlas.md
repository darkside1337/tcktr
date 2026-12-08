---
id: ADR-0012
title: Adopt Atlas as the design system
status: Accepted
date: 2026-12-08
deciders: project owner
supersedes: none
affects: [DESIGN, ARCHITECTURE, src/app/globals.css, src/app/layout.tsx]
---

## Context

The application shell shipped with the shadcn neutral default: an unthemed
black-and-white palette, Geist, and a `/design` route exploring candidate
directions. The product needs a visual language that survives a dense staff
queue, a customer-facing thread, nine control states and WCAG 2.2 AA, and it
needs one normative owner for its tokens before feature work begins.

## Options considered

- Keep the shadcn neutral default and style features ad hoc. This leaves no
  owner for colour roles or contrast, and every screen reinvents its own
  surfaces.
- Select a tinted or editorial direction. A coloured canvas competes with
  status and error signals, and a helpdesk's colour budget belongs to state.
- Adopt Atlas, the slate direction already built and measured on `/design`:
  a neutral canvas, one saturated primary fill, foreground-only accents, and
  a documented accessibility contract.
- Default to the light reading. It is the more familiar helpdesk palette, but
  the team chose Slate as the product's identity and treats light as the
  alternate reading rather than the primary one.

## Decision

Adopt Atlas. **Slate** is the default: a `#101010` canvas with the same
ultramarine primary as the light reading and accents lifted for the dark
canvas. **Slate Light** remains available through `<html class="light">`, a
plain class rather than a media query or a `.dark` toggle. The semantic token
contract, values for both readings and component rules live in
[DESIGN](../DESIGN.md); `src/app/globals.css` implements it and
`src/app/layout.tsx` loads Sen as `--font-sen`.

The direction ships no shadows, no tinted surfaces, no gradients and no
letter-spacing. Colour is foreground-only, borders are 1px, and status is
always carried by a label and glyph as well as a dot.

## Consequences

Every UI primitive now consumes semantic tokens (`background`, `surface`,
`border`, `control`, `focus`, status and priority) rather than raw neutrals,
so both readings are one class away and a component cannot drift by polarity.
The cost is that component work must respect the contrast floors and the
two-radius-plus-pill shape language, and any new colour needs a role rather
than a one-off value. Reverting to the stock shadcn palette would require
re-measuring contrast across every surface.

## References

[DESIGN](../DESIGN.md); [ARCHITECTURE §Living documentation](../ARCHITECTURE.md#living-documentation); [FLOWS §2.5](../FLOWS.md#25-accessibility-decisions); [PRD §10–11](../PRD.md#10-ux-requirements)
