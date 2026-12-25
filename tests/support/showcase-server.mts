import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { assertLocalValue } from "../../lib/db/local-url.ts";
import {
  SHOWCASE_BASE_URL,
  SHOWCASE_DIST_DIR,
  SHOWCASE_PORT,
} from "./showcase-harness.ts";

// Started by `playwright.showcase.config.ts` only when the showcase suite
// actually runs; `--list` never executes this file. It reads `.env.test`
// lazily, refuses any non-local database/Supabase target and starts a local
// production build/start with the three demo switches pinned for the harness.
const envFile = ".env.test";
if (!existsSync(envFile)) {
  console.error(
    "showcase e2e needs .env.test; run `pnpm run db:start && pnpm run db:env` first.",
  );
  process.exit(1);
}

const fileEnv = parseEnv(readFileSync(envFile, "utf8"));
for (const key of [
  "NEXT_PUBLIC_SUPABASE_URL",
  "DATABASE_URL",
  "DIRECT_DATABASE_URL",
] as const) {
  const value = fileEnv[key];
  if (!value) {
    console.error(`showcase e2e: .env.test is missing ${key}`);
    process.exit(1);
  }
  assertLocalValue(key, value);
}

const env: NodeJS.ProcessEnv = {
  ...process.env,
  ...fileEnv,
  DEMO_ENABLED: "1",
  DEMO_UPLOADS_ENABLED: "0",
  E2E_TEST_AUTH: "1",
  I18N_ARABIC_ENABLED: "1",
  NEXT_PUBLIC_APP_URL: SHOWCASE_BASE_URL,
  NEXT_DIST_DIR: SHOWCASE_DIST_DIR,
  NODE_ENV: "production",
};

let child: ChildProcess | null = null;
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
  process.on(signal, () => {
    child?.kill(signal);
  });
}

function run(command: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const next = spawn(command, args, { stdio: "inherit", env });
    child = next;
    next.on("error", reject);
    next.on("exit", (code, signal) => {
      resolve(code ?? (signal ? 1 : 0));
    });
  });
}

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const buildStatus = await run(pnpm, ["exec", "next", "build"]);
if (buildStatus !== 0) {
  process.exit(buildStatus);
}
const startStatus = await run(pnpm, [
  "exec",
  "next",
  "start",
  "--port",
  SHOWCASE_PORT,
]);
process.exit(startStatus);
