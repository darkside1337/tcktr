# Contributing

## Merging

- Before merging a branch whose base is behind `main`, merge `main` into the branch and run `pnpm run verify:full` on the combined tree.
- After each sequential merge, run `pnpm run verify:full` on `main` before merging the next branch.
- Milestone closeouts in [PROGRESS.md](PROGRESS.md) must cite the exact gated SHA. If the tree was not re-gated after the last code, test, config or merge change, mark it `unverified`, not `met`.
- A branch that changes test runner or server topology (for example `playwright.config.ts`, `playwright.prod.config.ts`, `tests/support/**` or `.github/workflows/ci.yml`) needs a diff of the shared config against the new base, plus a full browser run on the combination.
- Pull requests are checked against GitHub's synthetic merge ref, and pushes to `main` run the same full gate; do not merge locally around required checks.
