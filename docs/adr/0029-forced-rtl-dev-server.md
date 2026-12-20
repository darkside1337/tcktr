---
id: ADR-0029
title: Forced-RTL e2e specs run against a separate dev server
status: Accepted
date: 2026-12-20
deciders: project owner
supersedes: none
affects: [ADR-0027, SPEC §15, tests/README.md, TEST-PERF.md]
---

## Context

ADR-0027 moved the main Playwright suite to `next build && next start` so that
the browser suite exercises production behaviour instead of `next dev`.
ADR-0025 D12/D13 make `pseudo-rtl` a non-production test locale and
deliberately reject it in production; `tests/e2e/i18n-locale.spec.ts` asserts
that production rejection. The Phase 1 forced-RTL specs
(`tests/e2e/i18n-rtl.spec.ts`, `tests/e2e/mobile-i18n-rtl.spec.ts`) use the
`pseudo-rtl` cookie to exercise RTL layout with stable English copy before
Arabic catalogs exist. After Phase 1 and the production-build change were
merged, the combined suite failed those 8 forced-RTL tests with
`dir="ltr"`.

## Options considered

- **Accept `pseudo-rtl` in production or drop the production rejection.**
  Rejected: it violates D12/D13 and weakens the production safety contract.
- **Switch the forced-RTL specs to the `ar` cookie.** Rejected: production
  Arabic falls back to English today but changes `lang`, and it would couple
  layout specs to future translated copy; `pseudo-rtl` exists to keep them
  language-independent.
- **Run the forced-RTL specs against a second dev-mode server** (chosen): the
  production-build server remains the default for every other project, while
  the two forced-RTL specs keep their assertions and exercise the
  non-production locale as designed.

## Decision

1. `playwright.config.ts` starts a second `next dev` server on the next local
   port (3101 when the app URL uses 3100) with `NEXT_DIST_DIR=.next-rtl` and
   `NODE_ENV=development`.
2. The `chromium-rtl` and `mobile-rtl` projects match only
   `tests/e2e/i18n-rtl.spec.ts` and `tests/e2e/mobile-i18n-rtl.spec.ts` and
   use that server's base URL; `chromium` and `mobile-smoke` ignore those
   specs.
3. Every other project, the auth setup, the production-rejection test in
   `i18n-locale.spec.ts`, and the manual production smoke stay on the port
   3100 production server. `playwright.prod.config.ts` starts only the
   production server.

## Consequences

- `verify:full` covers both production-build behaviour and the forced-RTL
  layout specs without changing assertions or production behaviour.
- A full e2e invocation starts two servers and owns both fixed ports 3100 and
  3101; concurrent invocations per checkout remain unsupported. `.next-rtl/`
  is gitignored and ignored by ESLint.
- `next dev` regenerates `next-env.d.ts` and `tsconfig.json` type paths for
  `.next-rtl`; those generated edits are reverted and not committed.

## References

[ADR-0027](0027-production-build-e2e.md),
[ADR-0025](0025-internationalisation-and-arabic-support.md),
[SPEC §15](../SPEC.md#15-testing-strategy),
[tests/README.md](../../tests/README.md), [TEST-PERF](../TEST-PERF.md)
