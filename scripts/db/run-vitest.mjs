import { spawnSync } from "node:child_process";

// `pnpm test -- --project integration` forwards the literal separator to the
// script. Strip it so Vitest receives the documented `--project` flag.
const args = process.argv.slice(2);
if (args[0] === "--") {
  args.shift();
}

const result = spawnSync("pnpm", ["exec", "vitest", "run", ...args], {
  stdio: "inherit",
});

process.exit(result.status ?? 1);
