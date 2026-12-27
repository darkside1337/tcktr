import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";

/** One marker directory per Playwright invocation. Gitignored with `.test-runs/`. */
export const E2E_RUN_DIR_ENV = "TCKTR_E2E_RUN_DIR";
export const E2E_RUNS_ROOT = join(".test-runs", "e2e");

// The config runs in the runner and in every worker; workers inherit the
// runner's environment, so only the first process to ask creates an id. Global
// teardown asks in the runner and therefore reads exactly this run's markers.
export function e2eRunDir(): string {
  const configured = process.env[E2E_RUN_DIR_ENV];
  if (configured) {
    return configured;
  }
  const created = join(E2E_RUNS_ROOT, randomUUID());
  process.env[E2E_RUN_DIR_ENV] = created;
  return created;
}

export function e2eInvocationId(): string {
  return basename(e2eRunDir());
}

export function e2eOutputDir(): string {
  return join("test-results", e2eInvocationId());
}

export function e2eAuthStatePath(): string {
  return join(e2eOutputDir(), "auth.json");
}

export function e2eJunitPath(): string {
  return join(e2eOutputDir(), "junit.xml");
}

export function e2eJsonPath(): string {
  return join(e2eOutputDir(), "report.json");
}

export function e2eHtmlReportDir(): string {
  return join("playwright-report", e2eInvocationId());
}

export function e2eProdOutputDir(): string {
  return join("test-results", `prod-${e2eInvocationId()}`);
}
