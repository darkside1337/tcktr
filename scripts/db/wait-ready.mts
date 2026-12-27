import { spawnSync } from "node:child_process";
import { assertLocalValue } from "../../lib/db/local-url.ts";

const READY_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 1_000;

const envOutput = spawnSync(
  "pnpm",
  ["exec", "supabase", "status", "-o", "env"],
  { encoding: "utf8" },
);

if (envOutput.status !== 0) {
  process.stderr.write(envOutput.stderr ?? "");
  console.error("db:wait-ready: could not read `supabase status -o env`");
  process.exit(1);
}

const status: Record<string, string> = {};
for (const line of envOutput.stdout.split("\n")) {
  const match = /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim());
  if (match) status[match[1]] = match[2];
}

for (const key of ["API_URL", "PUBLISHABLE_KEY", "MAILPIT_URL"]) {
  if (!status[key]) {
    console.error(`db:wait-ready: missing ${key} in supabase status output`);
    process.exit(1);
  }
}

assertLocalValue("API_URL", status.API_URL);
assertLocalValue("MAILPIT_URL", status.MAILPIT_URL);

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`,
    );
  }
  return result.stdout.trim();
}

function containerNames() {
  return run("docker", [
    "ps",
    "--filter",
    "name=supabase_",
    "--format",
    "{{.Names}}",
  ])
    .split("\n")
    .filter(Boolean);
}

function checkContainers(required: string[]) {
  const names = containerNames();
  for (const service of required) {
    if (!names.some((name) => name.includes(`supabase_${service}_`))) {
      throw new Error(`missing Supabase ${service} container`);
    }
  }
  for (const name of names) {
    const health = run("docker", [
      "inspect",
      "--format",
      "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}",
      name,
    ]);
    if (health !== "none" && health !== "healthy") {
      throw new Error(`${name} health is ${health}`);
    }
  }
}

function checkPostgres() {
  const containers = containerNames();
  const dbContainer = containers.find((name) => name.includes("supabase_db_"));
  if (!dbContainer) throw new Error("missing Supabase db container");
  run("docker", [
    "exec",
    dbContainer,
    "pg_isready",
    "-U",
    "postgres",
    "-d",
    "postgres",
  ]);
}

async function checkHttp(name: string, url: string, headers: HeadersInit = {}) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`${name} health returned HTTP ${response.status}`);
  }
  return response;
}

async function checkServices() {
  checkPostgres();
  checkContainers([
    "db",
    "auth",
    "storage",
    "realtime",
    "inbucket",
    "rest",
    "kong",
  ]);
  const headers = { apikey: status.PUBLISHABLE_KEY };
  await checkHttp("auth", `${status.API_URL}/auth/v1/health`, headers);
  const storage = await checkHttp(
    "storage",
    `${status.API_URL}/storage/v1/health`,
    headers,
  );
  const storageBody = (await storage.json()) as { healthy?: boolean };
  if (storageBody.healthy !== true) {
    throw new Error("storage health response did not report healthy=true");
  }
  await checkHttp("rest", `${status.API_URL}/rest/v1/`, headers);
  await checkHttp("mailpit", `${status.MAILPIT_URL}/api/v1/info`);
}

const deadline = Date.now() + READY_TIMEOUT_MS;
let lastError = "no health checks completed";
while (Date.now() < deadline) {
  try {
    await checkServices();
    console.log(
      "db:wait-ready: Postgres, Auth, Storage, Realtime, REST and Mailpit are ready",
    );
    process.exit(0);
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

console.error(
  `db:wait-ready: services were not ready within ${READY_TIMEOUT_MS / 1000}s: ${lastError}`,
);
process.exit(1);
