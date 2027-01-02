---
id: ADR-0036
title: Showcase lobby sign-in link on the same origin
status: Accepted
date: 2027-01-02
deciders: project owner
supersedes: ADR-0034 (unset/hidden lobby sign-in link decision and accepted risk only)
affects: [SPEC §17, SPEC §19, DEPLOYMENT, FLOWS, PROGRESS]
---

## Context

[ADR-0034](0034-demo-on-existing-project.md) left `DEMO_SIGN_IN_URL` unset in
production, so the Showcase lobby hid its top-right Sign in link and the owner
navigated to `/login` directly. The lobby and normal sign-in live on the same
origin (`https://tcktr.vercel.app`), and the `DEMO_SIGN_IN_URL` validator
rejected both root-relative paths and same-origin absolute `https` URLs on a
hosted origin because it required a different origin from `NEXT_PUBLIC_APP_URL`.

The owner requested the visible top-right "Sign in to Tcktr" link on the
homepage. Showing it on the existing production origin requires accepting
same-origin destinations in the validator and configuring production.

## Decision

1. **Accept same-origin destinations.** The pure validator in
   `lib/demo/sign-in-link.ts` accepts a root-relative same-origin path such as
   `/login` on both loopback and hosted app origins, and a hosted origin may
   use an absolute `https` destination on either the same origin or a different
   origin. Existing protections remain: no credentials, no non-`http(s)`
   schemes, no backslashes, no protocol-relative paths, no resolved pathname
   starting with `//`, hosted destinations must be `https` and never loopback,
   and canonicalized origin comparison (protocol, lowercased
   trailing-dot-stripped hostname, normalized port) still rejects same-origin
   relative path escapes and trailing-dot/loopback equivalents as before.
   Unset `DEMO_SIGN_IN_URL` still hides the link with no implicit `/login`
   fallback, and invalid values still fail closed at build and runtime.

2. **Production configuration.** Production applies `DEMO_SIGN_IN_URL=/login`
   (Production scope only) on redeploy. Preview remains `DEMO_ENABLED=0`, so
   `DEMO_SIGN_IN_URL` is ignored there. After redeploy, the lobby renders the
   existing top-right "Sign in to Tcktr" link pointing to the same-origin
   `/login` in the same tab; `/login` continues to be the normal real-app
   Google sign-in.

## Options considered

- **Leave the link hidden and use `/login` directly (ADR-0034).** Rejected by
  the owner: the homepage should expose the normal-app sign-in entry.
- **Implicit `/login` fallback when `DEMO_SIGN_IN_URL` is unset.** Rejected:
  keeping unset as the explicit hidden state preserves the existing
  configuration kill control and avoids changing behavior for deployments that
  intentionally hide the link.
- **Set an absolute same-origin URL such as `https://tcktr.vercel.app/login`.**
  Supported by the validator, but `/login` is simpler, matches the local
  `.env.test` value and stays same-origin without hard-coding the hostname.
- **Keep the different-origin requirement and use a separate sign-in origin.**
  Rejected: normal production is the same Vercel project and Supabase
  deployment ([ADR-0034](0034-demo-on-existing-project.md)); a second origin
  would add configuration for no security benefit.

## Consequences

- Production lobby shows the top-right Sign in link to `/login`; it creates no
  demo assignment, session or cookie and is unaffected by demo cookies.
- ADR-0034's unset/hidden sign-in-link decision and its matching accepted risk
  are superseded only by this record; the rest of ADR-0034 remains in force and
  its file is unchanged.
- [SPEC §17](../SPEC.md#17-environment-and-deployment),
  [DEPLOYMENT](../DEPLOYMENT.md) and the lobby flows record the updated
  validator contract and production value.

## References

- [ADR-0034](0034-demo-on-existing-project.md)
- [SPEC §17](../SPEC.md#17-environment-and-deployment)
- [DEPLOYMENT](../DEPLOYMENT.md)
- [FLOWS](../FLOWS.md)
