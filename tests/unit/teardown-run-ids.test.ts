import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readRunIds } from "@/tests/global-teardown";

const dirs: string[] = [];

function markerDir(entries: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "tcktr-run-ids-"));
  dirs.push(dir);
  for (const [file, contents] of Object.entries(entries)) {
    writeFileSync(join(dir, file), contents);
  }
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("readRunIds", () => {
  it("reads only the marker directory it is given, in both directions", () => {
    const dirA = markerDir({ "a.json": JSON.stringify({ runId: "run-a" }) });
    const dirB = markerDir({ "b.json": JSON.stringify({ runId: "run-b" }) });

    expect([...readRunIds(dirA).runIds]).toEqual(["run-a"]);
    expect([...readRunIds(dirB).runIds]).toEqual(["run-b"]);
  });

  it("reports an unparseable marker without dropping the readable ones", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dir = markerDir({
      "good.json": JSON.stringify({ runId: "run-good" }),
      "bad.json": "{not json",
    });

    const result = readRunIds(dir);

    expect([...result.runIds]).toEqual(["run-good"]);
    expect(result.unparseableFiles).toEqual(["bad.json"]);
    expect(warn).toHaveBeenCalledWith(
      "Could not read e2e run id file bad.json",
    );
  });
});
