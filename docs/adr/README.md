# Architecture Decision Records

An ADR records why an architectural choice was made, the options rejected, and the consequences. `Accepted` means the project has adopted the decision; it does not imply that a hosted or operational verification gate has passed.

Use `Proposed` for a candidate decision awaiting adoption, `Accepted` for the current decision, `Superseded` when a later ADR replaces it, and `Deprecated` when it no longer applies. Record verification dependencies in the decision and consequences rather than treating them as completed proof.

Number records sequentially in the order listed in SPEC §19. Keep an existing number when a decision is superseded; add the replacement as the next number and link the history in its metadata.

| ADR      | Decision                                                           | Record                                                                                                          |
| -------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| ADR-0001 | Code boundaries                                                    | [Code boundaries](0001-code-boundaries.md)                                                                      |
| ADR-0002 | Auth session handling (Auth mail superseded by ADR-0014)           | [Auth session handling and Auth mail](0002-auth-session-and-mail.md)                                            |
| ADR-0003 | Driver, transaction RLS and drift gate                             | [Driver, transaction RLS and drift gate](0003-driver-transaction-rls-drift.md)                                  |
| ADR-0004 | Database roles and Data API                                        | [Database roles and Data API](0004-database-roles-data-api.md)                                                  |
| ADR-0005 | Membership-based tenant authorization                              | [Membership-based tenant authorization](0005-membership-tenant-authorization.md)                                |
| ADR-0006 | Visibility of derived records                                      | [Visibility of derived records](0006-derived-record-visibility.md)                                              |
| ADR-0007 | Privileged operations and audit                                    | [Privileged operations and audit](0007-privileged-operations-and-audit.md)                                      |
| ADR-0008 | Attachment lifecycle and upload transport (superseded by ADR-0021) | [Attachment lifecycle and upload transport](0008-attachment-lifecycle-and-upload.md)                            |
| ADR-0009 | Notification delivery                                              | [Notification delivery](0009-notification-delivery.md)                                                          |
| ADR-0010 | RLS identity helper                                                | [RLS identity helper](0010-rls-identity-helper.md)                                                              |
| ADR-0011 | Quota failure direction                                            | [Quota failure direction](0011-quota-failure-direction.md)                                                      |
| ADR-0012 | Adopt Atlas as the design system                                   | [Adopt Atlas as the design system](0012-adopt-atlas.md)                                                         |
| ADR-0013 | Move the source tree to the repository root                        | [Move the source tree from src/ to the repository root](0013-root-level-source-tree.md)                         |
| ADR-0014 | Google-only sign-in and no Auth email in v1                        | [Google-only sign-in and no Auth email in v1](0014-google-only-sign-in.md)                                      |
| ADR-0015 | Organisation chrome is presentation                                | [Organisation chrome is presentation, resolved in the layout](0015-organisation-chrome-is-presentation.md)      |
| ADR-0016 | Reading preference is per browser                                  | [The reading is a per-browser preference](0016-reading-preference.md)                                           |
| ADR-0017 | Slug history is recorded by a structural trigger                   | [Slug history is recorded by a structural trigger](0017-structural-slug-history-trigger.md)                     |
| ADR-0018 | Invitation preview and acceptance                                  | [Invitation preview and acceptance](0018-invitation-preview-and-acceptance.md)                                  |
| ADR-0019 | Ticket creation, numbering and rate limits                         | [Ticket creation, numbering and rate limits](0019-ticket-creation-numbering-and-rate-limits.md)                 |
| ADR-0020 | Table-wide grants for the shared application role                  | [Table-wide grants for the shared application role](0020-table-wide-grants-for-shared-app-role.md)              |
| ADR-0021 | Authenticated direct attachment uploads and daily cleanup          | [Authenticated direct attachment uploads and daily cleanup](0021-authenticated-direct-attachment-upload.md)     |
| ADR-0022 | Notification Realtime delivery                                     | [Notification Realtime delivery](0022-notification-realtime-delivery.md)                                        |
| ADR-0023 | Account lifecycle, unassignment and account deletion ordering      | [Account lifecycle, unassignment and account deletion ordering](0023-account-lifecycle-and-unassignment.md)     |
| ADR-0024 | Private avatars bucket and server-mediated avatar download         | [Private avatars bucket and server-mediated avatar download](0024-private-avatars-and-avatar-downloads.md)      |
| ADR-0025 | Internationalisation and Arabic (RTL) support with next-intl       | [Internationalisation and Arabic (RTL) support with next-intl](0025-internationalisation-and-arabic-support.md) |
| ADR-0026 | Notification read transport and refresh coalescing                 | [Notification read transport and refresh coalescing](0026-notification-read-transport.md)                       |
| ADR-0027 | E2E runs against a production build                                | [E2E runs against a production build](0027-production-build-e2e.md)                                             |
| ADR-0028 | Login role bootstrap and attribute ownership                       | [Login role bootstrap precedes migrations; db:env owns its attributes](0028-login-role-bootstrap.md)            |
| ADR-0029 | Forced-RTL e2e specs run against a separate dev server             | [Forced-RTL e2e specs run against a separate dev server](0029-forced-rtl-dev-server.md)                         |
| ADR-0030 | Showcase sandbox lifecycle and privileged operations               | [Showcase sandbox lifecycle and privileged operations](0030-showcase-sandbox-lifecycle.md)                      |
| ADR-0031 | Cloudflare Workers and vinext hosting (superseded by ADR-0033)     | [Cloudflare Workers and vinext hosting with Supabase](0031-cloudflare-workers-vinext-hosting.md)                |
| ADR-0032 | GitHub Actions deploy orchestrator (superseded by ADR-0033)        | [GitHub Actions deployment orchestrator for Cloudflare Workers](0032-github-actions-deployment-orchestrator.md) |
| ADR-0033 | Vercel Hobby hosting with Supabase                                 | [Vercel Hobby hosting with Supabase](0033-vercel-hobby-hosting.md)                                              |
| ADR-0034 | Showcase demo on the existing Vercel project and Supabase database | [Showcase demo on the existing Vercel project and Supabase database](0034-demo-on-existing-project.md)          |
