# Tcktr — Porting the canvas into the app

How a Doop frame becomes a screen in this repository. [UI-REFERENCE](UI-REFERENCE.md) says what each screen is and which frame owns it; this file says how to build it without inventing a second design system, a second route tree or a second authorization path.

It owns the translation procedure and port-time rules. It does not own frames or geometry (UI-REFERENCE), tokens, components or voice (DESIGN), routes, copy, states or accessibility decisions (FLOWS), the directory tree or execution rules (SPEC §4), slice order and definitions of done (ROADMAP), schema and policy (SPEC), or file locations (ARCHITECTURE). Where this file needs one of those facts it links.

## 1. Frame to code

| On the canvas                         | In the app                                                                              | Rule                                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Frame page (Staff, Customer, Auth)    | `app/**/layout.tsx` chrome                                                              | Built once per subtree; never repeated in a page.                                                  |
| Composite screen frame                | `app/**/page.tsx`, a Server Component                                                   | Load through feature queries, then compose. No layout logic here.                                  |
| Component main on the Components page | `components/ui/*` when generic, `features/*/components/*` when it knows a domain object | Generic primitives are shared; product rows belong to their feature (SPEC §4.1).                   |
| Prototype edge                        | `<Link>`, `redirect()`, `router.push()`                                                 | Routes come from [FLOWS §4](FLOWS.md#4-route-map); `data-doop-*` is prototype wiring, not routing. |
| Copy-only state                       | A prop, variant or returned action state                                                | One component, different content. Never a route, never a new page.                                 |
| `StateSurface` frame                  | One component with `size="page" \| "inline"`                                            | P-21, P-22 and P-23 are one family, not three layouts.                                             |
| `var(--…)` in frame HTML              | `app/globals.css` `@theme inline`                                                       | Already maps the Atlas roles; add nothing. A raw value in a frame is a frame defect.               |
| `data-doop-theme="light"`             | `.light` on `<html>`, set from the browser's remembered reading                         | A token block, not a second tree (DESIGN §Colors); the only control is P-19's `ThemeToggle`.       |

Do not read CSS off a composite. The shell numbers live once in [UI-REFERENCE §4](UI-REFERENCE.md#4-shell-geometry), and the row, control and spacing rhythm in [DESIGN §Layout](DESIGN.md#layout) and [§Components](DESIGN.md#components). A measured offset inside a frame is a consequence of its content, not a constant.

## 2. Build order: vertical, screen by screen

Do not build "tokens → three shells → twenty primitives → screens → wiring". That order writes UI before its test, leaves the first screens dead until the end, and turns the primitives into guesses: you cannot know which props a row needs until two real screens use it. Tokens are the exception and are already done.

Build S-00 as a walking skeleton, one screen at a time, and extract chrome and primitives at their second use:

1. **P-01 sign-in** — `AuthShell`, `AuthCard`, `GoogleButton`, the OAuth action and `/auth/callback`. The first journey test is this screen plus the redirect.
2. **P-07 organisations** — the list, the create dialog, and the organisation-plus-owner-membership transaction. This is S-00's feature operation, so it is tested before the UI is finished.
3. **P-08 staff queue** — the full page composition against the real empty query: shell, header, filters, list region and pager. Its header bell renders without a count: S-00 has no notification read, and S-09 supplies it with P-18. Do not invent a placeholder number or drop the bell.
4. **P-21 no access** — the bare `StateSurface`, reached because a person with no membership must get not-found rather than an empty queue ([ROADMAP S-00](ROADMAP.md#s-00--walking-skeleton)).
5. **P-22 error and session expired** — the in-page state that keeps filters, pager and draft, not the `error.tsx` boundary (§5).

After S-00 the rule stays the same: a screen's slice brings its primitives, and a primitive is promoted on second use. By the end the set is large; building it up front is the anti-pattern, not the plan.

**Port the whole screen, not the slice's corner of it.** At a screen's first slice, compose every region and control the reference frame draws — filter row, pager, composer, rail, empty and failure slots — even when the operation behind a control lands later. A page missing its filters, pager and rail is not reviewable, and it gets rebuilt twice.

Completeness is structural, not invented. Data-bound regions show the real query's real state, usually empty; never seeded rows, and never a mock that hides a missing authorization path. A control whose operation is not built yet is rendered visibly disabled with a reason attached, then becomes live in the slice that owns the operation. Never hide it, and never ship it inert but enabled. No disabled control introduced by a screen may survive the slice that owns its operation.

Each slice declares its seams in ROADMAP. S-00 declares feature operation, RLS policy and journey. Write the failing test at the declared seam first and watch it fail for the stated reason; do not write a screen's tests after the screen. [SEAMS](SEAMS.md) says what each altitude catches and misses.

## 3. Where the code goes

[SPEC §4.1](SPEC.md#41-three-layer-directory-structure--baseline) owns the tree and [ARCHITECTURE §1](ARCHITECTURE.md#1-project-structure) projects it. In port terms:

- **Chrome** — header, rail, shells, skip link, notification bell — belongs in `components/shared`, because it spans features and owns no domain data.
- **Generic primitives** — button, input, dialog, table, empty, skeleton, spinner, pagination, sheet, tabs — belong in `components/ui`. Check what exists before authoring anything: `alert-dialog`, `empty`, `pagination`, `sheet`, `skeleton`, `spinner` and `table` are already there, so the port is a diff, not a rewrite.
- **Domain components** — `QueueRow`, `RequestRow`, `MemberRow`, `InvitationRow`, `AuditRow`, `NotificationItem`, `StatCard` — belong in `features/<area>/components`. They know a ticket, a member or a notification; that knowledge is the feature's.
- **Operations** — `features/<area>/actions.ts` for Server Action adapters, `mutations.ts` for writes, `queries.ts` for reads, `schemas.ts` for browser-safe validation. Cross-feature composition happens in the page (SPEC §4.4).
- **No new layers.** No `services/`, `repositories/`, controllers or base classes (SPEC §4.4.6).

Create files when a screen needs them. The tree is a shape, not a checklist.

## 4. Primitive rules

**Domain object in, slots out.** `QueueRow({ ticket, href })`, not twelve flat string props. The row knows how to render a ticket; it does not know what a filter query key is or how pagination is built.

**Variants named after the canvas, built with `cva`.** The frames already use `layout="row" | "stacked"`, `size="page" | "inline"`, `tone`, `state`. Mirror those names. Never `isPhone && isCompact && isLight`; viewport is not a variant, and light is a token derivation.

**No geometry constants inside a primitive.** Shell widths, the conversation split and the account column belong to the shell or the page grid. A primitive uses spacing tokens, `min-w-0` and intrinsic sizing. A `w-[1176px]` anywhere below the shell means the port has failed.

**Touch is `pointer: coarse`, not 390 px.** The frame's 390 behaviour is a layout reflow; the target size rule is [DESIGN §Components](DESIGN.md#components), and it applies to a coarse pointer at any width. P-09 and P-12 are the screens that expose the difference.

**Server by default.** A primitive is a Server Component unless it owns state, focus or an event. `"use client"` goes on that leaf, never on the page or the shell.

**Base UI, not Radix.** `components/ui` is built on `@base-ui/react`. Composition is the `render` prop, not `asChild`; a link rendered as a button also needs `nativeButton={false}`, or the anchor keeps button semantics and loses middle-click and open-in-new-tab. Radix-era shadcn snippets either fail to type-check or silently drop the anchor, which is the most common port-time foot-gun in this repo.

**Confirmations use `AlertDialog`.** Role change, removal, revoke and slug change are `alertdialog`s naming the consequence. Do not build them on `Dialog`, and do not use a blanket "Are you sure?".

**Reuse before authoring.** `Empty`, loading skeletons, the pager, sheets and dialogs exist. A new primitive needs a screen that the existing one cannot serve.

## 5. Next.js 16 rules that decide structure

- **`params` and `searchParams` are Promises.** `await` them in pages and layouts. Validate `searchParams` with a schema before it reaches a query; a type assertion is not validation. P-08, P-09, P-13, P-17 and P-18 all carry filter or panel state through the URL.
- **A layout is async and receives `params`, but it does not re-render on client navigation.** That is the constraint, not "a layout cannot know the role". Chrome is chosen once per layout instance. A mutation that changes the viewer's own membership or role must end in a redirect or `router.refresh()`; a slug change is a different segment and resolves again. See [ADR-0015](adr/0015-organisation-chrome-is-presentation.md).
- **The layout is presentation, never authorization.** Staff and customer surfaces share routes ([FLOWS §4](FLOWS.md#4-route-map)), so chrome must come from the layout; authorization must not. Every query and mutation re-verifies membership and capability independently (SPEC §4.4.4). The layout's role is a rendering input, never a permission.
- **Loading is a Suspense boundary around the region, not a whole-page skeleton.** `loading.tsx` alone cannot keep the header, filters and pager in place with `aria-busy` on the list; the first-load recipe is [FLOWS §9](FLOWS.md#9-cross-screen-states).
- **`error.tsx` is a crash boundary, not P-22.** A segment error replaces the page, so the filters, pager and draft that P-22 preserves would vanish. P-22 is a state inside the page; session expiry arrives as returned action state. In 16.5.1 the props are `{ error, retry }`; prefer `retry` (stable since 16.3), though `reset` still exists to clear the error without refetching. `global-error.tsx` is not P-22 either.
- **`notFound()` for P-21 uses two thin boundaries sharing one implementation.** Unknown route, unknown slug, no membership and another customer's ticket all resolve to one generic `StateSurface` and never confirm that a resource exists. `app/not-found.tsx` renders the bare root surface; `app/o/[orgSlug]/not-found.tsx` catches `notFound()` thrown beneath the real organisation layout, hides the normal staff or customer chrome on mount, and never renders demo chrome; `app/demo/o/[orgSlug]/not-found.tsx` owns the separate demo recovery boundary (including `DemoBar`). All boundaries read their context, metadata and actions from `components/shared/p21-context.tsx`; do not duplicate P-21 logic in any boundary.
- **Do not enable `forbidden()`.** It maps to P-23 conceptually, but it is experimental in 16.5.1 behind `authInterrupts`. Render P-23 from the page's role check before the forbidden screen renders. P-21 stays 404-shaped for another customer's ticket; a 403 would confirm that the ticket exists.
- **Caching stays off.** Authenticated routes are dynamic and must never be cached (SPEC §14). Leave Cache Components off until a slice genuinely needs it. After a mutation, call `revalidatePath` inside `actions.ts`; a dynamic segment needs the `type` argument. The single-argument `revalidateTag` is deprecated and does nothing without tagged data; `updateTag` is for read-your-own-writes and only once `use cache` exists.
- **`proxy.ts` refreshes sessions and hints redirects; it does not authorize** (SPEC §4.2), and Server Functions cannot be assumed to pass through its matcher.

## 6. State and mutations

- A Server Action returns its outcome. A 409 version conflict is returned state that the page renders (P-10's conflict surface), not a thrown error and not an alert.
- Show pending, then confirmed or conflicted. Never optimistic status or assignment: a concurrent update can invalidate both (FLOWS §2.6). Optimism is acceptable only where the canvas shows an immediate local effect and no conflict is possible, such as marking a notification read.
- Field errors use `aria-invalid` and `aria-describedby` beside the field, plus a summary that links each one and takes focus after a failed submit. P-12 and P-15 share this pattern.
- Drafts live in the form or client state and survive a failed send and an expired session (P-22). Do not clear a textarea on failure.
- Search, filters, sort and page number live in the URL. Panel and dialog open state does not.

## 7. Port loop for one screen

1. Read the sheet and open the reference frame, not a state frame.
2. Copy the sheet's **code-time** list into the issue as acceptance criteria. It is the part a still cannot hold and a reviewer will otherwise miss.
3. Write the failing test at the seam the slice declares.
4. Build against the reference frame at 1440, then 834 where one exists, then 390.
5. Run keyboard and axe over the interactive parts; confirm the announcements and focus returns the code-time list names.
6. Compare visually; fix structure and rhythm, not the frame's incidental offsets.
7. Only then the next state. A copy-only state needs no new port: compose it from the family's frame and FLOWS copy.

## 8. Refuse

- Porting every component before the first slice (the set is [UI-REFERENCE §3](UI-REFERENCE.md#3-canvas-map)). S-00 needs about five.
- Treating `app/design-system/page.tsx` as a page template. It is the modularised living reference under `app/design-system/`.
- A role-neutral shell, or the same shell for staff and customers (FLOWS §2.6).
- Duplicating shell markup per page, or branching the shell inside a page.
- Hiding a forbidden action with CSS instead of not rendering it.
- Porting the 200–380 px prototype overlays as screens, or every state frame as a route.
- Shipping a stripped page because a later slice owns part of it. Port the composition whole and disable what cannot act yet.
- `any`-ing Base UI props to get green, or using `asChild` out of Radix habit.
- Chasing the measured offsets inside a frame, or inventing a breakpoint beyond the width classes in [UI-REFERENCE §2](UI-REFERENCE.md#2-how-to-read-a-frame).
- Enabling experimental `authInterrupts` for one screen, or caching an authenticated route.
- Writing a third design document. Frames, tokens, copy and tree already have owners.

## 9. Where the facts live

| Question                                             | Owner                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------- |
| Which frame, what composition, what is code-time     | [UI-REFERENCE](UI-REFERENCE.md)                                     |
| Route, copy, states, accessibility decisions         | [FLOWS](FLOWS.md) §2.5, §4–§6                                       |
| Tokens, typography, layout rhythm, components, voice | [DESIGN](DESIGN.md)                                                 |
| Directory ownership and execution rules              | [SPEC §4](SPEC.md#4-application-architecture-and-code-organization) |
| Slice order and definition of done                   | [ROADMAP](ROADMAP.md) §4                                            |
| Schema, RLS, invariants                              | [SPEC](SPEC.md)                                                     |
| Why an architectural choice was made                 | [docs/adr/](adr/README.md)                                          |
| What exists, what passed, what is blocked            | [PROGRESS](PROGRESS.md)                                             |
