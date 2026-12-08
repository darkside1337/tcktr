# Tcktr — Test Seams

These definitions are canonical; ROADMAP and every test plan point here. The list is the standing pre-agreement: a slice declares which of these it exercises. These are test altitudes, not module boundaries.

**domain** — pure logic with no I/O, such as the ticket transition rule. Catches rule errors, including every forbidden pair. Misses wiring and persistence.

**schema** — input validation at the boundary. Catches malformed and hostile input. Misses anything after parse.

**feature operation** — a server operation against real Postgres under real roles. Catches authorization, atomicity and concurrency. Misses presentation.

**RLS policy** — SQL executed as the application role and as a plain user role. Catches cross-tenant and derived-record leaks. Misses application behaviour. Here the database _is_ the public interface, so SQL assertions are correct; everywhere else, asserting through the database instead of through the operation is an anti-pattern.

**HTTP surface** — a Server Action or Route Handler exercised end to end. Catches session, wiring and redirects. Misses deep persistence behaviour.

**journey** — a browser-level user story. Catches whole-system integration. Misses rare paths, which are too slow to enumerate.
