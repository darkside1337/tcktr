import { sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  E2E_RUN_DIR_ENV,
  E2E_RUNS_ROOT,
  e2eRunDir,
} from "@/tests/support/run-dir";

let saved: string | undefined;

beforeEach(() => {
  saved = process.env[E2E_RUN_DIR_ENV];
  delete process.env[E2E_RUN_DIR_ENV];
});

afterEach(() => {
  if (saved === undefined) {
    delete process.env[E2E_RUN_DIR_ENV];
  } else {
    process.env[E2E_RUN_DIR_ENV] = saved;
  }
});

describe("e2eRunDir", () => {
  it("reuses the directory already configured for this invocation", () => {
    process.env[E2E_RUN_DIR_ENV] = "/tmp/configured-run";
    expect(e2eRunDir()).toBe("/tmp/configured-run");
  });

  it("keeps one stable directory under .test-runs/e2e per invocation", () => {
    const first = e2eRunDir();

    expect(first.startsWith(`${E2E_RUNS_ROOT}${sep}`)).toBe(true);
    expect(e2eRunDir()).toBe(first);
  });

  it("gives overlapping invocations different directories", () => {
    const first = e2eRunDir();
    delete process.env[E2E_RUN_DIR_ENV];
    const second = e2eRunDir();

    expect(second).not.toBe(first);
  });
});
