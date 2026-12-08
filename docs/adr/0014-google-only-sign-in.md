---
id: ADR-0014
title: Google-only sign-in and no Auth email in v1
status: Accepted
date: 2026-12-08
deciders: project owner
supersedes: ADR-0002 (mail decision only)
affects:
  [PRD §7.1, §11, §14; SPEC §3, §5, §13, §19, §20; ROADMAP; FLOWS; ARCHITECTURE]
---

## Context

AUTH-03 (password reset) and AUTH-07 (a verified email before invitation
acceptance) were P0 requirements, and Supabase's built-in mail path sends two
messages an hour to pre-authorised addresses only. That forced a custom SMTP
provider (Resend) with SPF, DKIM and DMARC into the release gates as external
lead time, and bought register, verify-email and two password-reset screens with
it.

A Google sign-in was then run against the hosted project on 2026-12-08. It
created the user with `auth.users.email_confirmed_at` already set, and returned
an `ES256` token carrying a `kid`, so `getClaims()` verifies locally. The only
verification signal in that token is `user_metadata.email_verified`, which the
user can rewrite through `updateUser`.

## Options considered

- **Email/password with custom SMTP.** Keeps AUTH-03, at the cost of DNS
  propagation, deliverability debugging and two reset screens. None of that
  transfers to the tenancy, authorization or transaction work this project
  exists to demonstrate.
- **Magic link over the same SMTP.** The same gate with one screen fewer and no
  password-reset flow. Still an external lead time before the invite slice can
  be exercised.
- **Google only.** Removes the mail path entirely: no SMTP provider, no DNS
  records, no verification or recovery mail, no password storage. Costs every
  user a Google account.

## Decision

Google is the only identity provider in v1. Sign-in is `signInWithOAuth` with
PKCE and a `/auth/callback` route. `lib/auth` stays the single seam, so a second
provider is configuration rather than redesign. Verification is read from
`auth.users.email_confirmed_at` and never from user metadata. v1 sends no
authentication email: invitations remain copyable `/invite/[token]` links
(`OD-08`) and application email stays deferred (`NOT-05`). Tests authenticate
through the local stack's email/password provider, which exists for local and CI
only. `AUTH-03` is removed and the mail half of ADR-0002 is replaced; its
session decision stands.

## Consequences

- No SMTP provider, DNS records or deliverability gate in Foundation or Core; the
  former Resend work leaves the critical path in [ROADMAP](../ROADMAP.md).
- Register, verify-email and password-reset screens leave [FLOWS](../FLOWS.md);
  sign-in becomes one action.
- A person without a Google account cannot use v1. That is a recorded product
  constraint, not an oversight.
- `AUTH-07`'s negative test changes shape: Google identities are always
  confirmed, so "an unconfirmed user holding a valid token" is constructible only
  against the local stack with email confirmations on. The hosted assertion
  becomes a verified address that does not match the invitation.
- Test users are local email/password accounts. No credential path used by tests
  exists on the hosted project.
- A reviewer needs a Google account, so seeded demo data must work for a
  first-time sign-in (S-13).
- Observed, not assumed: `alg` is `ES256` with a `kid`; `email` is a top-level
  claim; `provider` is in `app_metadata`; `email_verified` exists only in
  `user_metadata`; the token carries `amr: [{ "method": "oauth" }]` and
  `"aal": "aal1"`. Re-read these facts before trusting any later claim about
  verification.

## References

[ADR-0002](0002-auth-session-and-mail.md); [PRD §7.1](../PRD.md#71-authentication-and-account),
[§11](../PRD.md#11-non-functional-requirements),
[§14](../PRD.md#14-product-decisions-register-all-resolved-in-v12);
[SPEC §5](../SPEC.md#5-identity-sessions-and-authentication),
[§13](../SPEC.md#13-realtime-notifications-and-email),
[§20](../SPEC.md#20-technical-spikes-and-release-gates);
[ROADMAP](../ROADMAP.md); [FLOWS](../FLOWS.md)
