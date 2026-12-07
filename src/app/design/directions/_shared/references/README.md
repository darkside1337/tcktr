# Frozen style references

Read-only inputs for the three design directions. Do not edit these files and do
not fetch the source URLs during the build — these copies are the authority.

| File                   | Direction | Upstream purpose | Theme |
| ---------------------- | --------- | ---------------- | ----- |
| `ink-hellotime.md`     | `ink`     | Hellotime        | light |
| `atlas-21n.md`         | `atlas`   | 21n / Memotron   | light |
| `grove-customer-io.md` | `grove`   | Customer.io      | mixed |

## Provenance

Extracted on 2026-12-07 from `styles.refero.design` style pages. Refero states
that its measurements are normalised, that roles and recommendations are
interpreted, and that its HTML examples are reconstructions rather than source
components. These are third-party reconstructions of publicly observable design
signals, not the brands' own design systems. Do not copy trade dress, logos or
assets from them, and do not ship these files or their brand names in product
UI. They exist for internal evaluation and are deleted with this folder.

## What they actually are

All three are **marketing-surface** references: 1200px page widths, 64–96px
section gaps, 56–96px display type. They describe landing pages, not dense
application chrome. Every direction must therefore justify a translation rather
than apply the reference directly. The Kept / Translated / Dropped table in each
guide is where that justification lives.

## The three conflicts to watch

1. `ink` forbids colour for status and state, while Tcktr has five statuses and
   four priorities. Resolve it with glyph, weight and border; prove the five
   remain distinguishable in greyscale.
2. `atlas` allows accent colour only as punctuation at small sizes. A status dot
   qualifies; a tinted row or a coloured chip fill does not.
3. `grove` uses `#abffae` as a CTA and focus glow, which fails contrast on
   white. Use it as a fill with dark text, never as text on a light surface, and
   pair the glow with a real focus indicator.

## Scale discipline

None of the three display scales belongs in an application. Carry the type
voice, not the sizes: 32–44px is the ceiling for in-app headings, and 40–56px
is the range for queue rows.
