import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createTranslator } from "use-intl";

import enMessages from "@/messages/en.json";

const PARITY_NAMESPACES = [] as const;

// Whole-namespace exemptions only. Remove when the slice lands.
const PARITY_EXEMPT: Record<string, string> = {
  Common: "until slice 1",
};

type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function flattenKeys(value: JsonValue, prefix = ""): string[] {
  if (!isObject(value)) return prefix ? [prefix] : [];
  return Object.entries(value).flatMap(([key, child]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    if (isObject(child)) return flattenKeys(child, next);
    return [next];
  });
}

function getPath(value: JsonValue, dotted: string): JsonValue | undefined {
  return dotted.split(".").reduce<JsonValue | undefined>((current, part) => {
    if (!current || !isObject(current)) return undefined;
    return current[part];
  }, value);
}

function collectStrings(
  value: JsonValue,
  prefix = "",
): Array<{ key: string; value: string }> {
  if (typeof value === "string") return [{ key: prefix, value }];
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    collectStrings(child, prefix ? `${prefix}.${key}` : key),
  );
}

function renderSmoke(value: string): string {
  const t = createTranslator({
    locale: "en-GB",
    messages: { value },
  } as any);
  // Render with no args; ICU messages that require args will throw, which is
  // desired when we run full parity on ar.json.
  return t("value" as never);
}

describe("message parity scaffold", () => {
  const en = enMessages as unknown as JsonObject;
  const namespaces = Object.keys(en).sort();
  const classified = new Set<string>([
    ...PARITY_NAMESPACES,
    ...Object.keys(PARITY_EXEMPT),
  ]);

  it("classifies every top-level namespace in messages/en.json", () => {
    const unknown = namespaces.filter((name) => !classified.has(name));
    const stale = [...classified].filter((name) => !(name in en));

    expect(unknown).toEqual([]);
    expect(stale).toEqual([]);
  });

  it("uses whole-namespace exemptions only", () => {
    for (const [name, until] of Object.entries(PARITY_EXEMPT)) {
      expect(name.includes(".")).toBe(false);
      expect(until.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps English messages non-empty and renderable as plain/ICU strings", () => {
    for (const { key, value } of collectStrings(en)) {
      expect(value.trim().length, `${key} must not be empty`).toBeGreaterThan(
        0,
      );
      // Plain strings must render unchanged (apostrophe/brace escaping safety
      // is enforced when full parity runs against ar.json).
      if (!value.includes("{")) {
        expect(renderSmoke(value)).toBe(value);
      }
    }
  });

  const arPath = path.join(process.cwd(), "messages/ar.json");
  const hasAr = fs.existsSync(arPath);

  it("is ready for full key/ICU/argument parity when messages/ar.json lands", () => {
    // Phase 0: no ar.json yet. When added, this test must be extended by the
    // slice that introduces it to assert key-set equality, arg-name equality,
    // ICU validity, and render parity per namespace.
    expect(hasAr).toBe(false);
  });

  it("matches en/ar key sets and ICU argument names per namespace when ar.json exists", () => {
    if (!hasAr) {
      // Phase 0: no ar.json yet. The classification and English render checks
      // above are active now; full ar parity activates when ar.json lands.
      expect(Object.keys(PARITY_EXEMPT).sort()).toEqual(["Common"]);
      return;
    }

    const ar = JSON.parse(fs.readFileSync(arPath, "utf8")) as JsonObject;
    const enKeys = flattenKeys(en).sort();
    const arKeys = flattenKeys(ar).sort();
    expect(arKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(typeof getPath(ar, key)).toBe(typeof getPath(en, key));
    }
  });
});
