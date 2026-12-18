---
id: ADR-0016
title: The reading is a per-browser preference
status: Accepted
date: 2026-12-11
deciders: project owner
supersedes: none
affects:
  [
    DESIGN §Colors,
    §Components; FLOWS §6,
    §9; UI-REFERENCE P-19; SPEC §19; ADR-0012,
  ]
---

## Context

[ADR-0012](0012-adopt-atlas.md) makes Slate the product and leaves **Slate Light** available through `<html class="light">`, "a plain class rather than a media query or a `.dark` toggle". It never says who sets the class, so in practice nobody did: the four light composites (P-01, P-08, P-09, P-13) proved the derivation, and every other screen had no way to reach its light reading.

A design review asked where a theme control belongs, if anywhere. The answer had to respect the rest of the decision: light is a token derivation, not a second design language, and not a copied dark frame.

## Options considered

- **An icon in the shared header.** `AppHeader` covers 58 frames and `CustomerHeader` 19, so the control is two component changes; worse, the 390 header is already tight (menu, organisation, bell, account) and the org name truncates. A header icon is also a shortcut that duplicates the state held elsewhere. Rejected.
- **A row in the account menu.** The account menu has no designed open state on the canvas, and a menu is a shortcut, not the home of a saved setting. Rejected.
- **Organisation settings (P-15).** The reading belongs to the person, not the tenant; an organisation-level control would flip every colleague's canvas. Rejected.
- **Follow the operating system with `prefers-color-scheme`.** Contradicts ADR-0012, makes the product's appearance unpredictable in screenshots and tests, and gives the person no say. Rejected.
- **An Appearance section on P-19, remembered in the browser.** Chosen.

## Decision

The reading is chosen once, by the person, in a `SettingsSection` titled Appearance on P-19, using `ThemeToggle`: a two-option group of a crescent Dark and a sun Light, applied at once with no Save.

The choice is local to the browser: it is written to browser storage (or a cookie) and applied by setting the existing `light` class on `<html>` before first paint. It is not stored on the account, never an organisation setting, never follows the operating system, and no screen other than P-19 offers a control.

## Consequences

P-19 gains a fourth section: its five desktop states and the phone frame were redrawn and a light composite was added; the six redrawn frames were re-approved on 2026-12-11. The four existing light composites keep their job as proof of the derivation; P-19 joins them and is the only one that also shows the control.

The reading is per browser, so nothing is added to the database: no column, no policy and no cross-device promise. Signing in elsewhere, or clearing site data, starts from the default dark reading.

The class must be applied before first paint — a cookie read in the server render or a blocking inline boot script before the body content — not in a client effect, or the first frame shows the wrong reading. The implementation follows shadcn's [Next.js dark-mode guide](https://ui.shadcn.com/docs/dark-mode/next.md): `next-themes` with a `ThemeProvider`, `attribute="class"`, `defaultTheme="dark"` and `enableSystem` left off, plus `suppressHydrationWarning` on `<html>` for the class set before hydration. Where the guide differs, our defaults win: its `system` default does not apply, because the reading must never follow the operating system. The four light composites remain the visual proof; DESIGN stays the only owner of the token contract.

The pinned `next-themes@0.4.6` is patched to omit its React-rendered inline script because React 19 warns when a `script` element renders during client remounts such as nested not-found boundaries. A root `BootScript` renders a raw inline script in a hidden `div` first in `<body>`; it reads `localStorage.theme` and applies the `light`/`dark` class and `colorScheme` to `<html>` before first paint, and flushes React 19/Next 16 streamed Suspense boundary swaps (`$RC`/`$RV`/`$RB`) immediately so no hidden duplicate template remains beside hydrated content. Provider state, `useTheme` and `localStorage` persistence remain as shipped by `next-themes`, and the immediate `$RC` boundary flush intentionally removes React's 300 ms reveal throttle on streamed boundaries (an accepted tradeoff; the loading fallback remains in the server HTML).

## References

[ADR-0012](0012-adopt-atlas.md); [DESIGN §Colors](../DESIGN.md#colors); [FLOWS §9](../FLOWS.md#9-cross-screen-states); [UI-REFERENCE P-19](../UI-REFERENCE.md)
