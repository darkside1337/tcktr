import { afterEach, describe, expect, it } from "vitest";
import {
  E2E_RUN_DIR_ENV,
  e2eAuthStatePath,
  e2eHtmlReportDir,
  e2eInvocationId,
  e2eOutputDir,
  e2eProdOutputDir,
} from "@/tests/support/run-dir";

const originalRunDir = process.env[E2E_RUN_DIR_ENV];

afterEach(() => {
  if (originalRunDir === undefined) {
    delete process.env[E2E_RUN_DIR_ENV];
  } else {
    process.env[E2E_RUN_DIR_ENV] = originalRunDir;
  }
});

describe("playwright artifact paths", () => {
  it("reuses the same invocation paths when the run dir is already configured", () => {
    process.env[E2E_RUN_DIR_ENV] = ".test-runs/e2e/inv-123";

    expect(e2eInvocationId()).toBe("inv-123");
    expect(e2eOutputDir()).toBe("test-results/inv-123");
    expect(e2eAuthStatePath()).toBe("test-results/inv-123/auth.json");
    expect(e2eHtmlReportDir()).toBe("playwright-report/inv-123");
    expect(e2eProdOutputDir()).toBe("test-results/prod-inv-123");

    // Same configured invocation => same paths.
    expect(e2eOutputDir()).toBe("test-results/inv-123");
    expect(e2eAuthStatePath()).toBe("test-results/inv-123/auth.json");
  });

  it("produces distinct output and auth paths for different invocations", () => {
    process.env[E2E_RUN_DIR_ENV] = ".test-runs/e2e/inv-a";
    const outputA = e2eOutputDir();
    const authA = e2eAuthStatePath();
    const htmlA = e2eHtmlReportDir();
    const prodA = e2eProdOutputDir();

    process.env[E2E_RUN_DIR_ENV] = ".test-runs/e2e/inv-b";
    const outputB = e2eOutputDir();
    const authB = e2eAuthStatePath();
    const htmlB = e2eHtmlReportDir();
    const prodB = e2eProdOutputDir();

    expect(outputA).not.toBe(outputB);
    expect(authA).not.toBe(authB);
    expect(htmlA).not.toBe(htmlB);
    expect(prodA).not.toBe(prodB);
    expect(outputA).toBe("test-results/inv-a");
    expect(outputB).toBe("test-results/inv-b");
    expect(authA).toBe("test-results/inv-a/auth.json");
    expect(authB).toBe("test-results/inv-b/auth.json");
  });
});
