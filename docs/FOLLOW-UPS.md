# Audit follow-ups

- **OD-04 revisit:** Owners cannot delete their account and there is no ownership transfer; needs its own spec.
- **Batch 1 rollout order:** Apply migrations `20261218130000_account_deletion_guards`, `20261218140000_ticket_customer_role_guard` and `20261218150000_ticket_audit_org_scope` before deploying the app code.
- Lower-severity claims-only auth guard pattern remains on these routes (no loop now because /login gates getUser; consider shared requireUser helper later): app/invite/[token]/page.tsx:255/:303, app/organisations/page.tsx:29/:41/:51, app/page.tsx:8, app/o/[orgSlug]/layout.tsx:35, app/o/[orgSlug]/require-organization-page.ts:42-47. Do not fix now.
- private.assign_ticket_number() overflows int4 at explicit ticket number 2147483647 because greatest(next_ticket_number, new.number + 1) overflows; low likelihood, do not fix now.
- **Lost reply response error boundary:** A lost or failed reply response renders the global error page and unmounts the composer; should show an inline retry state instead.
- **findReplay key reuse:** findReplay matches organization+ticket+author+key only; a replayed key with a different body or visibility returns the original message and reports success, silently dropping the new content. Needs its own spec: return a distinct key-reuse-conflict result, compare a stored content hash (may need a migration), and surface it in the client. Not a quick patch because false mismatches would break legitimate lost-response retries.
