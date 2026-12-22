# Tcktr — Agent Guide

Tcktr is a multi-tenant customer support ticketing app (Next.js 16 App Router, TypeScript, Supabase Postgres under RLS, Drizzle, Vitest, Playwright). `pnpm` only; never npm, npx or yarn. Version pins are deliberate and [SPEC §3](docs/SPEC.md#3-technology-baseline) owns them.

**Commands.** `pnpm install` installs the toolchain, `pnpm run dev` starts the development server and `pnpm run build` builds the application. `pnpm run format` and `pnpm run format:check` must pass before a change is done. Prettier is canonical for Markdown, so do not hand-format around it. Test and lint run with `pnpm run test:unit`, `pnpm run test:integration`, `pnpm run test:e2e` and `pnpm run lint`; `pnpm run verify` runs the format, typecheck, lint and both Vitest projects, `pnpm run verify:unit` skips the database, and `pnpm run verify:full` adds the browser suite.

## Where things live

| Document                             | Owns                                                                        | Read it when                                                       |
| ------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [PRD](docs/PRD.md)                   | Product intent: requirements, priorities, personas, success criteria.       | You need to know what the product must do, or why.                 |
| [SPEC](docs/SPEC.md)                 | The normative technical contract: schema, policies, invariants and gates.   | You are changing behaviour that a test or migration must enforce.  |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Orientation and index: where pieces live and how they fit together.         | You are new here, or tracing a request path.                       |
| [ROADMAP](docs/ROADMAP.md)           | Delivery: milestones, slices, order, dependencies and exit criteria.        | You are picking up work, or need the slice's definition of done.   |
| [FLOWS](docs/FLOWS.md)               | Information architecture: screens, states, routes and user journeys.        | You are designing or changing a screen, or tracing a flow.         |
| [PROGRESS](docs/PROGRESS.md)         | Current state: what exists, what passed, what is blocked.                   | You are starting a session, or reporting status.                   |
| [HANDOFF](docs/HANDOFF.md) (local)   | Live session handoff (~1 page): status, task, branch, decisions, next step. | You are resuming agent work in this checkout; overwrite each time. |
| [CONSTRAINTS](docs/CONSTRAINTS.md)   | The enforceable quality bar and what lowering it looks like.                | Before you skip, weaken or rewrite a test, or relax a gate.        |
| [SEAMS](docs/SEAMS.md)               | The six canonical test seams and what each catches and misses.              | You are choosing or writing tests.                                 |
| [DESIGN](docs/DESIGN.md)             | Visual language, tokens, primitives and state vocabulary.                   | The normative visual contract and token owner.                     |
| [UI-REFERENCE](docs/UI-REFERENCE.md) | Screen to frame index, composition, geometry and code-time limits.          | You are porting a screen or starting a slice with UI in it.        |
| [PORTING](docs/PORTING.md)           | Translation procedure: build order, primitive rules and port-time limits.   | You are turning a frame into code, or deciding where it belongs.   |
| [docs/adr/](docs/adr/README.md)      | Decision rationale: context, options rejected and consequences.             | A decision looks wrong, or you want to reverse one.                |

**Test seams.** The six seams and what each catches and misses are in [SEAMS](docs/SEAMS.md).
They are the standing pre-agreement: a slice declares which it exercises. These are test altitudes, not module boundaries.

## How work is built

- Red before green. Write the failing test first and watch it fail for the stated reason. One cycle at a time: one failing test, one minimal implementation, repeat.
- Never write a test after the implementation it covers, and never write all of a slice's tests before implementing any of it; a batch of red tests is the horizontal anti-pattern.
- Refactoring belongs to review, not the build cycle.
- Do not lower a test, assertion or gate to reach green ([CONSTRAINTS](docs/CONSTRAINTS.md)); do not claim a gate passed before its spike ran; do not invent commands, requirements or version numbers.

## Working rules

- Git uses SSH: `origin` is `git@github.com:darkside1337/tcktr.git`. Do not switch it to HTTPS; pushes authenticate with the SSH key, not browser credentials.
- ADRs are append-only. Supersede an accepted decision with a new record; never edit the old one.
- One owner per fact: link to it rather than copying it. Never restate schema, RLS predicates or capability cells outside SPEC.
- Anything durable that appears in PROGRESS must be promoted to its owning document in the same session.
- Keep the local [HANDOFF](docs/HANDOFF.md) current while work is in progress: one gitignored living file, overwritten wholesale on every update (never appended, never committed). Start it with a one-line status (`In progress`, `Blocked`, or `Complete`); keep it to about one page and link to PROGRESS.md or logs instead of duplicating them; record task, branch/commits, decisions, gate commands and results, and next step. It is not authoritative for product facts; link to the owning docs instead.
- Do not reformat a document while making an unrelated change.

**Supabase MCP.** `supabase-hosted` has write access and is for inspection and one-off repair only; Drizzle owns durable schema, so `apply_migration` or ad-hoc DDL is not a migration path. Studio is off, so local MCP is unavailable. MCP results are not evidence for Spike A0 or A2.

## Orchestration

Orchestrated delegation runs strictly through the T3 orchestration tools — `delegate_task`, `task_status` and `task_cancel`. Do not launch native subagent tools for orchestration; they are not observable or cancellable from T3.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
