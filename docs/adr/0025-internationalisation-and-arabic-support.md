---
id: ADR-0025
title: Internationalisation and Arabic (RTL) support with next-intl
status: Accepted
date: 2026-12-19
deciders: project owner
supersedes: none
affects: [SPEC §3, ARCHITECTURE, DESIGN, ROADMAP §7, FOLLOW-UPS]
---

## Context

Tcktr needs a complete, reviewed Arabic (RTL) experience alongside English. [ROADMAP §7](../ROADMAP.md#7-deferred-and-out-of-scope) deferred UI/server-message internationalisation as a v2 candidate and required revisiting only after every v1 slice is complete. The owner approved the i18n scope (D0) and the implementation plan ([docs/plans/i18n-next-intl.md](../plans/i18n-next-intl.md), decisions D0-D16). This ADR records the architectural decisions; the plan owns phased delivery, inventories and test strategy.

## Options considered

- **Locale-prefixed routes / next-intl routing middleware.** Rejected for v1: Tcktr is an authenticated helpdesk, not an SEO surface. Prefixing would rewrite hard-coded same-origin paths through `/login`, `/organisations`, `/o/[orgSlug]/...`, `/auth/callback` and `/invite/[token]`, and would require proxy/URL-builder/e2e changes. Revisit only if public localised URLs become a requirement.
- **Profile-stored locale in the initial delivery.** Rejected for now: it needs a migration and a profiles-specific guarded `updated_at` trigger (the shared `private.set_updated_at()` also serves organisations, memberships and tickets, and `profiles.updated_at` drives member "Last active"). Parked in [FOLLOW-UPS](../FOLLOW-UPS.md).
- **Translate or backfill stored database content.** Rejected: audit/notification rows store structured codes and IDs; English is derived at read time. Stored sentinels (`'Deleted User'`, `'User'`) are rendered by flag/event type, never by string comparison. No data migration.
- **Parallel formatter/translation layers per feature.** Rejected: one shared i18n infrastructure owns locale resolution, formatting and typed messages; features own namespaces.

## Decision

1. **Scope gate (D0).** Internationalisation is approved by this ADR. [ROADMAP §7](../ROADMAP.md#7-deferred-and-out-of-scope) records the approval; production Arabic enablement waits for M4 (staff and admin complete) per the plan.
2. **Library and routing (D1, D3).** Adopt `next-intl` (pinned at install; plan baseline `4.17.4`) with no locale segment, no next-intl middleware, and `proxy.ts` unchanged. `i18n/request.ts` resolves locale in order cookie (`tcktr_locale`) -> `Accept-Language` -> `en`, validates against allowed locales, applies the release flag, and maps app locales (`en`, `ar`) to Intl tags (`en-GB`, `ar-u-ca-gregory-nu-latn`). `pseudo-rtl` is a non-production RTL test locale (English text, `dir="rtl"`), never accepted in production.
3. **Persistence and release flag (D2, D13).** Locale persistence is cookie-only for this delivery. `I18N_ARABIC_ENABLED` is a server env read only in `i18n/server-config.ts` (`import "server-only"`); `i18n/config.ts` stays flag-free. Flag off resolves `ar` to `en` and hides the switcher; `pseudo-rtl` is accepted whenever `NODE_ENV !== "production"` regardless of flag.
4. **Rendering and direction (D6, D12).** The root layout is async: it sets `<html lang dir>`, wraps Base UI `DirectionProvider` and `NextIntlClientProvider`, and keeps existing English `lang` values. `/design-system` is an English/LTR island (`dir="ltr" lang="en"`, nested `DirectionProvider direction="ltr"`, `:lang()`-scoped CSS), excluded from the translation catalog and literal-string lint.
5. **Typography and digits (D4, D5).** Arabic uses IBM Plex Sans Arabic (400/500/600/700, `arabic` subset, `preload: false`) scoped under `:lang(ar)`; Sen remains the Latin face. Arabic line-heights are looser via CSS custom properties and must not clip fixed-height rows. Digits remain Latin (`0-9`) via the Arabic Intl tag.
6. **Messages and formatting (D9, D14).** One catalog pair `messages/{en,ar}.json` is namespaced per feature; types derive from `typeof en`. Root provider ships the active-locale catalog filtered to a client-namespace allowlist, with per-route slicing only past a measured budget. Formatting uses the resolved Intl tag; table/ticket/dashboard-freshness dates stay UTC, saved-reply timestamps stay browser-local, and there is no global `timeZone`.
7. **Errors and validation (D8).** Mutations/domain validation throw typed `{code, params}`. Actions never call `getTranslations` directly; they use the injectable `getActionTranslator()` seam (`lib/i18n/server.ts`) and per-feature typed code-to-copy maps. Action state keeps `notice: string`; a locale switch performs a full document reload of the current URL (query preserved). Client-side Zod forms use a client `Validation` slice.
8. **Stored sentinels and bidi (D7).** No stored-data changes. Render deleted-user labels by `is_deleted`/event type; never translate the `'User'` fallback by string comparison. Ticket keys, emails, URLs, invitation links, filenames and slugs are LTR-isolated; user-generated text uses `dir="auto"` plus `unicode-bidi: isolate`; the wordmark stays LTR and is never mirrored.
9. **Quality gates (D9, D10, D11, D15, D16).** A glossary is required before the first Arabic keys. The language switcher ships in Phase 4 on `/login` and Account only, with option labels carrying their own `lang`. Delivery is vertical slices in customer-first order; every slice keeps English byte-identical, passes standard gates, and ships with Arabic disabled in production until M4. `pnpm run i18n:release-check` fails on non-empty namespace exemptions or untranslated Arabic values outside the brand/URL allowlist.

## Consequences

- The app gains `i18n/`, `messages/`, and `lib/i18n/` as shared infrastructure; feature namespaces remain feature-owned.
- Authenticated routes remain dynamic; `/design-system` becomes dynamic but stays an English/LTR island.
- The error-contract refactor is a behavior-preserving prerequisite for localized server action copy and is isolated as Phase 2 in the plan.
- No database migration is required for the initial delivery. Cross-device locale preference and sentinel-write cleanup remain parked follow-ups.
- Enabling Arabic before M4 is prohibited by the release gate; M3 is preview/demo-only.

## References

[ADR-0002](0002-auth-session-and-mail.md),
[ADR-0014](0014-google-only-sign-in.md),
[ADR-0016](0016-reading-preference.md),
[ADR-0023](0023-account-lifecycle-and-unassignment.md),
[SPEC §3](../SPEC.md#3-technology-baseline),
[ARCHITECTURE](../ARCHITECTURE.md),
[DESIGN](../DESIGN.md),
[ROADMAP §7](../ROADMAP.md#7-deferred-and-out-of-scope),
[i18n plan](../plans/i18n-next-intl.md),
[i18n findings](../plans/i18n-next-intl-findings.md)
