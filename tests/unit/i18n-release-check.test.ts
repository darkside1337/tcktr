import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

import { PARITY_EXEMPT } from "@/lib/i18n/parity-config";
import {
  collectReleaseViolations,
  isAllowedEqualValue,
} from "@/lib/i18n/release-check";
import arMessages from "@/messages/ar.json";
import enMessages from "@/messages/en.json";

describe("collectReleaseViolations", () => {
  it("passes the current catalogs with no parity exemptions", () => {
    expect(PARITY_EXEMPT).toEqual({});

    expect(
      collectReleaseViolations(enMessages, arMessages, PARITY_EXEMPT),
    ).toEqual([]);
  });

  it("reports every whole-namespace parity exemption", () => {
    const violations = collectReleaseViolations(enMessages, arMessages, {
      SomeNamespace: "until slice X",
    });

    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("SomeNamespace");
  });

  it("reports a translatable Arabic value that still equals English, with its dotted path", () => {
    const en = { Tickets: { pager: { next: "Next page" } } };
    const ar = { Tickets: { pager: { next: "Next page" } } };

    expect(collectReleaseViolations(en, ar, {})).toEqual([
      expect.stringContaining("Tickets.pager.next"),
    ]);
  });

  it("allows brand, example slug and placeholder-only equal values", () => {
    const en = {
      Common: { appName: "Tcktr" },
      Auth: { google: "Google" },
      Organizations: { create: { slugPlaceholder: "northwind" } },
      Audit: { target: { invitationWithRole: "{email} · {role}" } },
      Tickets: { count: "123", separator: "·" },
    };

    expect(collectReleaseViolations(en, structuredClone(en), {})).toEqual([]);
    expect(isAllowedEqualValue("Tcktr")).toBe(true);
    expect(isAllowedEqualValue("Google")).toBe(true);
    expect(isAllowedEqualValue("northwind")).toBe(true);
    expect(isAllowedEqualValue("{email} · {role}")).toBe(true);
    expect(isAllowedEqualValue("123")).toBe(true);
  });

  it("reports equal blank or whitespace-only values instead of allowing them", () => {
    const en = { Common: { empty: "", spaces: "   ", tabs: "\n\t" } };

    expect(collectReleaseViolations(en, structuredClone(en), {})).toEqual([
      expect.stringContaining("Common.empty"),
      expect.stringContaining("Common.spaces"),
      expect.stringContaining("Common.tabs"),
    ]);
    expect(isAllowedEqualValue("")).toBe(false);
    expect(isAllowedEqualValue("   ")).toBe(false);
  });

  it("does not allow arbitrary lowercase words or slugs", () => {
    expect(isAllowedEqualValue("save")).toBe(false);
    expect(isAllowedEqualValue("northwind-2")).toBe(false);
    expect(isAllowedEqualValue("tcktr")).toBe(false);

    expect(
      collectReleaseViolations(
        { Common: { save: "save" } },
        { Common: { save: "save" } },
        {},
      ),
    ).toEqual([expect.stringContaining("Common.save")]);
  });

  it("reports equal English copy inside nested plural/select messages", () => {
    const en = {
      Tickets: {
        pager: "{count, plural, one {# ticket} other {# tickets}}",
        assignee: "{gender, select, male {He} female {She} other {They}}",
      },
    };

    expect(collectReleaseViolations(en, structuredClone(en), {})).toEqual([
      expect.stringContaining("Tickets.pager"),
      expect.stringContaining("Tickets.assignee"),
    ]);
  });

  it("passes values that differ, including pure Arabic copy", () => {
    expect(
      collectReleaseViolations(
        { Common: { save: "Save" } },
        { Common: { save: "حفظ" } },
        {},
      ),
    ).toEqual([]);
  });

  it("leaves a missing Arabic leaf to the parity suite", () => {
    expect(
      collectReleaseViolations({ Common: { save: "Save" } }, {}, {}),
    ).toEqual([]);
  });

  it("CLI exits 0 on the current catalogs", () => {
    const result = spawnSync(
      process.execPath,
      ["scripts/i18n/release-check.mts"],
      { cwd: process.cwd(), encoding: "utf8" },
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("release check passed");
  });
});
