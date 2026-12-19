import { describe, expect, it } from "vitest";
import fs from "node:fs";

import { createPseudoMessages, pseudoExpandText } from "@/i18n/pseudo";

describe("pseudoExpandText", () => {
  it("is deterministic", () => {
    expect(pseudoExpandText("Save changes")).toBe(
      pseudoExpandText("Save changes"),
    );
  });

  it("expands plain text to exercise longer layouts", () => {
    const source = "No access to this organisation";
    expect(pseudoExpandText(source).length).toBeGreaterThan(source.length);
  });

  it("preserves simple ICU placeholders verbatim", () => {
    const output = pseudoExpandText("Hello {name}, you have {count} tickets");
    expect(output).toContain("{name}");
    expect(output).toContain("{count}");
  });

  it("preserves nested plural and select blocks verbatim", () => {
    const source =
      "{count, plural, one {# ticket} other {# tickets}} for {org}";
    const output = pseudoExpandText(source);
    expect(output).toContain(
      "{count, plural, one {# ticket} other {# tickets}}",
    );
    expect(output).toContain("{org}");
  });

  it("keeps apostrophes and quoted braces intact", () => {
    expect(pseudoExpandText("You've got mail")).toContain("'");
    expect(pseudoExpandText("Use '{' literally")).toContain("'{'");
  });

  it("leaves empty text empty", () => {
    expect(pseudoExpandText("")).toBe("");
  });
});

describe("createPseudoMessages", () => {
  it("preserves nested structure and expands every string leaf", () => {
    const messages = {
      Common: { appName: "Tcktr" },
      Tickets: {
        count: "{count, plural, one {# ticket} other {# tickets}}",
      },
    };

    const pseudo = createPseudoMessages(messages);

    expect(Object.keys(pseudo)).toEqual(Object.keys(messages));
    expect(Object.keys(pseudo.Common)).toEqual(["appName"]);
    expect(pseudo.Common.appName).toBe(pseudoExpandText("Tcktr"));
    expect(pseudo.Tickets.count).toContain(
      "{count, plural, one {# ticket} other {# tickets}}",
    );
  });

  it("does not mutate the source catalog", () => {
    const messages = { A: { b: "Hello" } };
    const snapshot = structuredClone(messages);

    createPseudoMessages(messages);

    expect(messages).toEqual(snapshot);
  });
});

describe("pseudo-rtl wiring", () => {
  it("expands messages in request config only for the pseudo-rtl locale", () => {
    const source = fs.readFileSync("i18n/request.ts", "utf8");
    expect(source).toContain("createPseudoMessages");
    expect(source).toContain("PSEUDO_RTL_LOCALE");
    expect(source).toContain('process.env.NODE_ENV === "production"');
  });
});
