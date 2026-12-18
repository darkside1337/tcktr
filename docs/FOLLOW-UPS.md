# Audit follow-ups

- **OD-04 revisit:** Owners cannot delete their account and there is no ownership transfer; needs its own spec.
- **Batch 1 rollout order:** Apply migrations `20261218130000_account_deletion_guards`, `20261218140000_ticket_customer_role_guard` and `20261218150000_ticket_audit_org_scope` before deploying the app code.
