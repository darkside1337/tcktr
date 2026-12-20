import { describe, expect, it } from "vitest";
import {
  findPhysicalUtilities,
  formatViolation,
  scanRepository,
} from "@/tests/support/physical-utilities";

describe("RTL physical-utility scan", () => {
  it("reports physical directional utilities with their line and token", () => {
    const source = [
      '<div className="ml-4 md:pr-8" />',
      '<span className="text-right border-r rounded-l-lg" />',
      '<nav className="space-x-2 -space-x-1 after:right-0 focus:left-4" />',
      '<svg className="translate-x-2 has-data-[icon=inline-end]:pl-1" />',
      '<div className="float-left object-right" />',
    ].join("\n");

    expect(findPhysicalUtilities(source, "fixture.tsx")).toEqual([
      { file: "fixture.tsx", line: 1, column: 17, token: "ml-4" },
      { file: "fixture.tsx", line: 1, column: 22, token: "md:pr-8" },
      { file: "fixture.tsx", line: 2, column: 18, token: "text-right" },
      { file: "fixture.tsx", line: 2, column: 29, token: "border-r" },
      { file: "fixture.tsx", line: 2, column: 38, token: "rounded-l-lg" },
      { file: "fixture.tsx", line: 3, column: 17, token: "space-x-2" },
      { file: "fixture.tsx", line: 3, column: 27, token: "-space-x-1" },
      { file: "fixture.tsx", line: 3, column: 38, token: "after:right-0" },
      { file: "fixture.tsx", line: 3, column: 52, token: "focus:left-4" },
      { file: "fixture.tsx", line: 4, column: 17, token: "translate-x-2" },
      {
        file: "fixture.tsx",
        line: 4,
        column: 31,
        token: "has-data-[icon=inline-end]:pl-1",
      },
      { file: "fixture.tsx", line: 5, column: 17, token: "float-left" },
      { file: "fixture.tsx", line: 5, column: 28, token: "object-right" },
    ]);
  });

  it("accepts logical utilities, non-directional lookalikes and comments", () => {
    const source = [
      '<div className="ms-4 me-2 ps-8 pe-0 start-0 end-4 text-start border-s rounded-e-md" />',
      '<div className="border-red-500 text-balanced md:border-r-0" />',
      "// legacy: ml-4 text-right",
      "/* left-0 pr-2 */",
      ' * <div className="right-2" />',
    ].join("\n");

    expect(findPhysicalUtilities(source, "fixture.tsx")).toEqual([
      { file: "fixture.tsx", line: 2, column: 46, token: "md:border-r-0" },
    ]);
  });

  it("allows only the documented centering pair and rejects either half alone", () => {
    const paired = '<div className="left-1/2 -translate-x-1/2" />';
    expect(findPhysicalUtilities(paired)).toEqual([]);

    expect(findPhysicalUtilities('<div className="left-1/2" />')).toEqual([
      { file: "<source>", line: 1, column: 17, token: "left-1/2" },
    ]);
    expect(
      findPhysicalUtilities('<div className="-translate-x-1/2" />'),
    ).toEqual([
      {
        file: "<source>",
        line: 1,
        column: 17,
        token: "-translate-x-1/2",
      },
    ]);
  });

  it("formats an already root-relative path without relativizing it again", () => {
    expect(
      formatViolation({
        file: "app/example/page.tsx",
        line: 12,
        column: 3,
        token: "ml-4",
      }),
    ).toBe("app/example/page.tsx:12:3 ml-4");
  });

  it("scans the product source and finds no physical directional utilities", () => {
    const { files, violations } = scanRepository();

    // Non-vacuous: the scan must still be walking the product source.
    expect(files.length).toBeGreaterThan(200);
    expect(violations.map(formatViolation)).toEqual([]);
  });
});
