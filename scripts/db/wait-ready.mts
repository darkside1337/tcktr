import { spawnSync } from "node:child_process";
import { assertLocalValue } from "../../lib/db/local-url.ts";
import { readSupabaseStatus } from "./supabase-status.mts";

const READY_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 1_000;
const HEALTH_CHECK_TIMEOUT_MS = 5_000;

const status = readSupabaseStatus("db:wait-ready", [
  "API_URL",
  "PUBLISHABLE_KEY",
  "MAILPIT_URL",
]);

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

const deadline = Date.now() + READY_TIMEOUT_MS;

function remainingTimeoutMs() {
  return Math.min(HEALTH_CHECK_TIMEOUT_MS, Math.max(1, deadline - Date.now()));
}

async function checkHttp(name: string, url: string, headers: HeadersInit = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remainingTimeoutMs());
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) {
      throw new Error(`${name} health returned HTTP ${response.status}`);
    }
    return response;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`${name} health check timed out`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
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
    const delay = Math.min(
      POLL_INTERVAL_MS,
      Math.max(0, deadline - Date.now()),
    );
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

console.error(
  `db:wait-ready: services were not ready within ${READY_TIMEOUT_MS / 1000}s: ${lastError}`,
);
process.exit(1);
