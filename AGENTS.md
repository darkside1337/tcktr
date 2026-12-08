# Tcktr — Agent Guide

## 1. What this repository is

An application shell exists: Next.js 16 App Router, Tailwind v4 tokens, shadcn/ui primitives and a /design-system route. No product features, database code or authentication yet. The target stack is Next.js 16 App Router, TypeScript, Supabase PostgreSQL with row-level security, Drizzle v1 pinned to a release candidate, Vitest and Playwright. The pins are deliberate; [SPEC §3](docs/SPEC.md#3-technology-baseline) owns the exact versions and the reasons for them.

## 2. Where things live

Every fact has one owner. Read the owner; do not trust a copy.

| Document                               | Owns                                                                      | Read it when                                                            |
| -------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [PRD](docs/PRD.md)                     | Product intent: requirements, priorities, personas, success criteria.     | You need to know what the product must do, or why.                      |
| [SPEC](docs/SPEC.md)                   | The normative technical contract: schema, policies, invariants and gates. | You are changing behaviour that a test or migration must enforce.       |
| [ARCHITECTURE](docs/ARCHITECTURE.md)   | Orientation and index: where pieces live and how they fit together.       | You are new here, or tracing a request path.                            |
| [ROADMAP](docs/ROADMAP.md)             | Delivery: milestones, slices, order, dependencies and exit criteria.      | You are picking up work, or need the slice's definition of done.        |
| [FLOWS](docs/FLOWS.md)                 | Information architecture: screens, states, routes and user journeys.      | You are designing or changing a screen, or tracing a flow.              |
| [PROGRESS](docs/PROGRESS.md)           | Current state: what exists, what passed, what is blocked.                 | You are starting a session, or reporting status.                        |
| [CONSTRAINTS](docs/CONSTRAINTS.md)     | The enforceable quality bar and what lowering it looks like.              | Before you skip, weaken or rewrite a test, or relax a gate.             |
| [REVIEW_REPORT](docs/REVIEW_REPORT.md) | Historical: an independent review of the earlier documents.               | You want provenance for a past finding; it is not current requirements. |
| [DESIGN](docs/DESIGN.md)               | Visual language, tokens, primitives and state vocabulary.                 | The normative visual contract and token owner.                          |
| [docs/adr/](docs/adr/README.md)        | Decision rationale: context, options rejected and consequences.           | A decision looks wrong, or you want to reverse one.                     |

## 3. Commands

`pnpm run format` rewrites Markdown with Prettier; `pnpm run format:check` verifies it. Both must pass before a change is considered done. pnpm is the only permitted package manager; never use npm, npx or yarn.

`pnpm install` installs the toolchain, `pnpm run dev` starts the development server and `pnpm run build` builds the application. Test and lint are **not yet available**; they arrive with the first slice, so do not invent command names for them.

### Supabase MCP

The local stack is deliberately minimal: database, API, Auth and mail. Studio, analytics, Edge Runtime, Storage and Realtime are disabled until their slices. Studio serves the local MCP endpoint, so local MCP is unavailable while Studio is off.

`supabase-hosted` is the remote path. It is project-scoped and has write access: neither `read_only` nor `skip_elicitations` is set in `opencode.json`, so destructive SQL still asks for confirmation. Writes are for inspection and one-off repairs; Drizzle remains the owner of durable schema changes, and `apply_migration` or ad-hoc DDL through `execute_sql` is not a migration path. The app's `.env.local` points at the hosted project; the local stack is for RLS and CI tests. MCP results are not evidence for Spike A0 or A2; those require a real `tcktr_login` connection through Supavisor.

## 4. The six seams

A slice declares which seams it exercises. These definitions are canonical; ROADMAP and every test plan point here.

**domain** — pure logic with no I/O, such as the ticket transition rule. Catches rule errors, including every forbidden pair. Misses wiring and persistence.

**schema** — input validation at the boundary. Catches malformed and hostile input. Misses anything after parse.

**feature operation** — a server operation against real Postgres under real roles. Catches authorization, atomicity and concurrency. Misses presentation.

**RLS policy** — SQL executed as the application role and as a plain user role. Catches cross-tenant and derived-record leaks. Misses application behaviour. Here the database _is_ the public interface, so SQL assertions are correct; everywhere else, asserting through the database instead of through the operation is an anti-pattern.

**HTTP surface** — a Server Action or Route Handler exercised end to end. Catches session, wiring and redirects. Misses deep persistence behaviour.

**journey** — a browser-level user story. Catches whole-system integration. Misses rare paths, which are too slow to enumerate.

## 5. How work is built

These are rules, not advice:

- Red before green. Write the failing test first and watch it fail for the stated reason.
- One cycle at a time: one failing test, one minimal implementation, repeat.
- Never write a test after the implementation it covers.
- Never write all of a slice's tests before implementing any of it. A capability slice decomposes into many cycles; a batch of red tests is the horizontal anti-pattern.
- Refactoring belongs to review, not to the build cycle.

ROADMAP owns slice definitions and exit criteria; [CONSTRAINTS](docs/CONSTRAINTS.md) owns the enforceable bar.

## 6. Working rules

- Git uses SSH: the `origin` remote is `git@github.com:darkside1337/tcktr.git`. Do not switch it to HTTPS; pushes authenticate with the SSH key, not browser credentials.
- One owner per fact: link to it rather than copying it.
- Anything durable that appears in PROGRESS must be promoted to its owning document in the same session.
- ADRs are append-only. Supersede an accepted decision with a new record; never edit the old one.
- Prettier is canonical for Markdown. Do not hand-format around it.
- Do not restate schema, RLS predicates or capability cells outside SPEC.

## 7. Prohibitions

- Do not edit a decided ADR.
- Do not claim a gate has passed before its spike ran.
- Do not invent commands, requirements or version numbers.
- Do not reformat a document while making an unrelated change.
- Do not lower a test to reach green.

## 8. Orchestration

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
