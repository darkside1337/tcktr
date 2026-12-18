# Audit follow-ups

- **OD-04 revisit:** Owners cannot delete their account and there is no ownership transfer; needs its own spec.
- **Batch 1 rollout order:** Apply migrations `20261218130000_account_deletion_guards`, `20261218140000_ticket_customer_role_guard` and `20261218150000_ticket_audit_org_scope` before deploying the app code.
- Lower-severity claims-only auth guard pattern remains on these routes (no loop now because /login gates getUser; consider shared requireUser helper later): app/invite/[token]/page.tsx:255/:303, app/organisations/page.tsx:29/:41/:51, app/page.tsx:8, app/o/[orgSlug]/layout.tsx:35, app/o/[orgSlug]/require-organization-page.ts:42-47. Do not fix now.
- private.assign_ticket_number() overflows int4 at explicit ticket number 2147483647 because greatest(next_ticket_number, new.number + 1) overflows; low likelihood, do not fix now.
