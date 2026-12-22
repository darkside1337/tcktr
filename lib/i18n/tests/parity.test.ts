import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl";

import arMessages from "@/messages/ar.json";
import enMessages from "@/messages/en.json";
import { collectStrings, type JsonValue } from "@/tests/support/i18n";

const PARITY_NAMESPACES = [
  "Common",
  "Auth",
  "InviteAcceptance",
  "Notifications",
  "Organizations",
  "Attachments",
  "Tickets",
  "Conversations",
  "Account",
  "Dashboard",
  "Members",
  "Invitations",
  "Audit",
] as const;

// Whole-namespace exemptions only. Remove when the slice lands.
const PARITY_EXEMPT: Record<string, string> = {};

const SAMPLE_DATE = new Date("2026-12-05T15:04:05Z");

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

// --- ICU inspection -------------------------------------------------------

type IcuArgument = { name: string; kind: string; branches: string[] };

const BRANCHING_KINDS = new Set(["plural", "select", "selectordinal"]);

// ICU quoting, modeled once for the scanner, the parser and brace matching:
// `''` is a literal apostrophe, and a single apostrophe before a syntax
// character opens a quoted literal that runs to the next apostrophe or the end
// of the text. `#` is only syntax inside a plural branch, so callers say
// whether it quotes.
function readQuote(
  text: string,
  start: number,
  hashIsSyntax: boolean,
): { end: number; literal: string } | null {
  if (text[start] !== "'") return null;
  if (text[start + 1] === "'") return { end: start + 2, literal: "'" };
  const next = text[start + 1];
  if (next === undefined) return null;
  if (next !== "{" && next !== "}" && !(hashIsSyntax && next === "#")) {
    return null;
  }
  let index = start + 1;
  let literal = "";
  while (index < text.length) {
    const char = text[index];
    if (char === "'") {
      if (text[index + 1] === "'") {
        literal += "'";
        index += 2;
        continue;
      }
      return { end: index + 1, literal };
    }
    literal += char;
    index += 1;
  }
  return { end: text.length, literal };
}

function findClosingBrace(text: string, start: number): number {
  let depth = 0;
  let index = start;
  while (index < text.length) {
    const quote = readQuote(text, index, true);
    if (quote) {
      index = quote.end;
      continue;
    }
    const char = text[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}

// The branch loop both walkers share: yields each `label {body}` pair of a
// plural/select argument, starting from the text after the argument header.
function* icuBranches(
  rest: string,
): Generator<{ branch: string; body: string }> {
  let cursor = 0;
  while (cursor < rest.length) {
    const branch = /^\s*[,]?\s*([\w=-]+)\s*\{/.exec(rest.slice(cursor));
    if (!branch) break;
    const open = cursor + branch[0].length - 1;
    const close = findClosingBrace(rest, open);
    if (close === -1) break;
    yield { branch: branch[1], body: rest.slice(open + 1, close) };
    cursor = close + 1;
  }
}

type IcuCondition = { name: string; branch: string };
type IcuLiteral = { text: string; conditions: IcuCondition[] };
type IcuBranchBody = IcuCondition & { body: string };

type IcuScan = {
  literals: IcuLiteral[];
  branchBodies: IcuBranchBody[];
};

// Literals at every depth. A literal inside a plural/select branch carries the
// branch conditions it lives under, so it is only checked against a render
// that actually selects that branch. `#` inside a plural branch is a number
// placeholder, not a literal, so it splits the surrounding text.
// next-intl rich tags (`<signIn>…</signIn>`) are markup, not copy: `t` renders
// their children without the tag, so the literal check compares the text
// between them. A tag that is never closed still fails at render time.
const richTag = () => /<\/?([A-Za-z][\w-]*)>/g;

function scanIcu(
  text: string,
  conditions: IcuCondition[] = [],
  insidePlural = false,
  scan: IcuScan = { literals: [], branchBodies: [] },
): IcuScan {
  let current = "";
  const flush = () => {
    const literal = current.replace(richTag(), "");
    if (literal.trim()) {
      scan.literals.push({ text: literal, conditions: [...conditions] });
    }
    current = "";
  };

  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "{") {
      const end = findClosingBrace(text, index);
      if (end === -1) break;
      flush();
      const inner = text.slice(index + 1, end);
      const match = /^\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z]+))?/.exec(inner);
      if (match && match[2] && BRANCHING_KINDS.has(match[2])) {
        const name = match[1];
        const kind = match[2];
        const rest = inner.slice(match[0].length);
        for (const { branch, body } of icuBranches(rest)) {
          const condition = { name, branch };
          scan.branchBodies.push({ ...condition, body });
          scanIcu(
            body,
            [...conditions, condition],
            insidePlural || kind === "plural" || kind === "selectordinal",
            scan,
          );
        }
      }
      index = end + 1;
      continue;
    }
    if (char === "'") {
      const quote = readQuote(text, index, insidePlural);
      if (quote) {
        current += quote.literal;
        index = quote.end;
        continue;
      }
    }
    if (insidePlural && char === "#") {
      flush();
      index += 1;
      continue;
    }
    current += char;
    index += 1;
  }
  flush();
  return scan;
}

function parseIcu(
  text: string,
  into: IcuArgument[] = [],
  insidePlural = false,
): IcuArgument[] {
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "'") {
      const quote = readQuote(text, index, insidePlural);
      if (quote) {
        index = quote.end;
        continue;
      }
    }
    if (char !== "{") {
      index += 1;
      continue;
    }
    const end = findClosingBrace(text, index);
    if (end === -1) break;
    const inner = text.slice(index + 1, end);
    const match = /^\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z]+))?/.exec(inner);
    if (match) {
      const name = match[1];
      const kind = match[2] ?? "simple";
      const branches: string[] = [];
      if (BRANCHING_KINDS.has(kind)) {
        const rest = inner.slice(match[0].length);
        for (const { branch, body } of icuBranches(rest)) {
          branches.push(branch);
          parseIcu(
            body,
            into,
            insidePlural || kind === "plural" || kind === "selectordinal",
          );
        }
      }
      into.push({ name, kind, branches });
    }
    index = end + 1;
  }
  return into;
}

const ENGLISH_LOCALE = "en-GB";
const ARABIC_LOCALE = "ar-u-ca-gregory-nu-latn";
// Covers every Arabic plural category (zero, one, two, few, many, other) and
// both English categories (one, other).
const PLURAL_SAMPLES = [0, 1, 2, 3, 11, 100] as const;

function defaultValue(arg: IcuArgument): unknown {
  switch (arg.kind) {
    case "plural":
    case "selectordinal":
      return PLURAL_SAMPLES[0];
    case "select":
      return arg.branches[0] ?? "other";
    case "number":
      return 3;
    case "date":
    case "time":
      return SAMPLE_DATE;
    default:
      return "Sample";
  }
}

// One value map per combination of branchable arguments, so every branch is
// rendered at least once. Plural arguments use the shared samples plus any
// exact numeric branch the message declares.
function sampleCombinations(
  args: IcuArgument[],
): Array<Record<string, unknown>> {
  const byName = new Map<string, IcuArgument>();
  for (const arg of args) {
    if (!byName.has(arg.name)) byName.set(arg.name, arg);
  }

  let combinations: Array<Record<string, unknown>> = [{}];
  for (const arg of byName.values()) {
    const choices: unknown[] =
      arg.kind === "select"
        ? arg.branches
        : arg.kind === "plural" || arg.kind === "selectordinal"
          ? [
              ...PLURAL_SAMPLES,
              ...arg.branches
                .filter((branch) => /^=?\d+$/.test(branch))
                .map((branch) => Number(branch.replace("=", ""))),
            ]
          : [defaultValue(arg)];
    combinations = combinations.flatMap((values) =>
      choices.map((choice) => ({ ...values, [arg.name]: choice })),
    );
  }
  return combinations;
}

// PluralRules is expensive to construct and the locale is fixed per call, so
// reuse one instance per locale (as the formatter caches in lib/i18n/format.ts).
const pluralRulesByLocale = new Map<string, Intl.PluralRules>();

function pluralRulesFor(locale: string): Intl.PluralRules {
  const cached = pluralRulesByLocale.get(locale);
  if (cached) return cached;
  const rules = new Intl.PluralRules(locale);
  pluralRulesByLocale.set(locale, rules);
  return rules;
}

function selectedBranch(
  arg: IcuArgument,
  value: unknown,
  locale: string,
): string {
  if (arg.kind === "select") return String(value);
  const number = Number(value);
  const exact = arg.branches.find(
    (branch) => branch === `=${number}` || branch === String(number),
  );
  if (exact) return exact;
  const category = pluralRulesFor(locale).select(number);
  return arg.branches.includes(category) ? category : "other";
}

// Builds the translator and rich-tag handlers once per message; the returned
// function only varies the values.
function createRenderer(
  locale: string,
  message: string,
): (values: Record<string, unknown>) => string {
  const t = createTranslator({
    locale,
    messages: { value: message },
  } as never) as unknown as {
    (key: string, values: Record<string, unknown>): string;
    rich(key: string, values: Record<string, unknown>): string;
  };

  // Rich tags are context variables to `t`; render them the way the product
  // does, with each tag returning its children unchanged.
  const tags = [
    ...new Set([...message.matchAll(richTag())].map((tag) => tag[1])),
  ].filter(Boolean);
  if (tags.length === 0) {
    return (values) => t("value", values);
  }
  const handlers = Object.fromEntries(
    tags.map((tag) => [tag, (chunks: string) => chunks]),
  );
  return (values) => t.rich("value", { ...values, ...handlers });
}

// Renders every branch combination and asserts the literals living under the
// selected branches survive. Also rejects an emptied branch: it would carry no
// literal for the survival check to catch.
function literalSurvivalFailures(
  key: string,
  message: string,
  locale: string,
  label: string,
): string[] {
  const failures = new Set<string>();
  const scan = scanIcu(message);
  const args = parseIcu(message);
  const render = createRenderer(locale, message);

  for (const branch of scan.branchBodies) {
    if (!branch.body.trim()) {
      failures.add(
        `${key}: ${label} branch ${branch.branch} of ${branch.name} is empty`,
      );
    }
  }

  for (const values of sampleCombinations(args)) {
    const selected: Record<string, string> = {};
    for (const arg of args) {
      if (!BRANCHING_KINDS.has(arg.kind) || arg.name in selected) continue;
      selected[arg.name] = selectedBranch(arg, values[arg.name], locale);
    }

    let rendered: string;
    try {
      rendered = render(values);
    } catch (error) {
      failures.add(
        `${key}: ${label} ICU failed to render ${JSON.stringify(values)}: ${String(error)}`,
      );
      continue;
    }

    // `t` keeps rich tags; the product renders them through `t.rich`. Compare
    // the text between the markup, which is what both paths display.
    const renderedText = rendered.replace(richTag(), "");

    for (const literal of scan.literals) {
      const applies = literal.conditions.every(
        (condition) => selected[condition.name] === condition.branch,
      );
      if (!applies || renderedText.includes(literal.text)) continue;
      failures.add(
        `${key}: ${label} literal ${JSON.stringify(literal.text)} was lost in rendering`,
      );
    }
  }
  return [...failures];
}

// Brand names stay Latin in every locale (plan §7). Rule: when an English
// message contains a brand token, the Arabic message must contain the same
// token unchanged; translating or dropping a brand is a parity failure.
const BRAND_TOKENS = ["Tcktr", "Google"] as const;

// Arabic literal parity: every literal in the Arabic message, including the
// ones inside plural/select branches, must survive its own ICU rendering
// (apostrophe/brace escaping included), and the brand tokens above must
// survive. Returns failure descriptions so the guard itself can be tested with
// synthetic values.
function literalParityFailures(
  key: string,
  english: string,
  arabic: string,
): string[] {
  const failures = literalSurvivalFailures(
    key,
    arabic,
    ARABIC_LOCALE,
    "Arabic",
  );
  for (const token of BRAND_TOKENS) {
    if (english.includes(token) && !arabic.includes(token)) {
      failures.push(`${key}: brand token ${token} is missing from Arabic`);
    }
  }
  return failures;
}

function argumentMap(message: string): Record<string, string> {
  return Object.fromEntries(
    parseIcu(message).map((arg) => [arg.name, arg.kind]),
  );
}

function branchesFor(
  message: string,
  kind: "plural" | "select" | "selectordinal",
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const arg of parseIcu(message)) {
    if (arg.kind === kind) result[arg.name] = [...arg.branches].sort();
  }
  return result;
}

const arabicPluralRules = pluralRulesFor(ARABIC_LOCALE);
const englishPluralRules = pluralRulesFor(ENGLISH_LOCALE);

function categoriesFor(
  rules: Intl.PluralRules,
  samples: readonly number[],
): string[] {
  return [...new Set(samples.map((n) => rules.select(n)))].sort();
}

describe("message parity", () => {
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
    for (const name of PARITY_NAMESPACES) {
      expect(PARITY_EXEMPT[name]).toBeUndefined();
    }
  });

  it("keeps English messages non-empty, valid ICU and renderable in every branch", () => {
    for (const { key, value } of collectStrings(en)) {
      expect(value.trim().length, `${key} must not be empty`).toBeGreaterThan(
        0,
      );
      expect(
        literalSurvivalFailures(key, value, ENGLISH_LOCALE, "English"),
        `${key} English literal parity`,
      ).toEqual([]);
    }
  });

  const ar: JsonObject = arMessages;
  const requiredNamespaces = namespaces.filter(
    (name) => !(name in PARITY_EXEMPT),
  );

  it("has every required namespace in the Arabic catalog", () => {
    for (const namespace of requiredNamespaces) {
      expect(ar, `${namespace} missing in ar.json`).toHaveProperty(namespace);
    }
  });

  it("matches en/ar key sets and value types for parity namespaces", () => {
    for (const namespace of requiredNamespaces) {
      const enValue = en[namespace] ?? null;
      const arValue = ar[namespace] ?? null;
      const enKeys = flattenKeys(enValue as JsonValue, namespace);
      expect(arValue, `${namespace} missing in ar.json`).not.toBeNull();
      expect(flattenKeys(arValue as JsonValue, namespace).sort()).toEqual(
        [...enKeys].sort(),
      );
      for (const key of enKeys) {
        expect(typeof getPath(ar, key)).toBe(typeof getPath(en, key));
      }
    }
  });

  it("keeps Arabic values non-empty, valid ICU, with matching arguments, select branches and surviving literals", () => {
    for (const namespace of requiredNamespaces) {
      const enStrings = collectStrings(en[namespace] as JsonValue, namespace);
      for (const { key, value } of enStrings) {
        const arValue = getPath(ar, key);
        expect(typeof arValue, `${key} must be a string in ar.json`).toBe(
          "string",
        );
        const arabic = arValue as string;
        expect(
          arabic.trim().length,
          `${key} must not be empty in ar.json`,
        ).toBeGreaterThan(0);

        // Valid ICU in both locales: a render must not throw.
        const renderArabic = createRenderer(ARABIC_LOCALE, arabic);
        expect(
          () => renderArabic(sampleCombinations(parseIcu(arabic))[0]),
          `${key} ar ICU`,
        ).not.toThrow();

        expect(argumentMap(arabic), `${key} argument names and kinds`).toEqual(
          argumentMap(value),
        );

        for (const [arg, branches] of Object.entries(
          branchesFor(value, "select"),
        )) {
          expect(
            branchesFor(arabic, "select")[arg],
            `${key} select branches for ${arg}`,
          ).toEqual(branches);
        }

        // Actually render the Arabic value: a literal must not be swallowed by
        // apostrophe/brace escaping, and a brand token must not be translated.
        expect(
          literalParityFailures(key, value, arabic),
          `${key} Arabic literal parity`,
        ).toEqual([]);
      }
    }
  });

  it("catches dropped Arabic literals and translated brand tokens", () => {
    expect(
      literalParityFailures("sample.escaped", "Hello {name}", "Hello {name"),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Arabic literal "Hello " was lost'),
      ]),
    );
    expect(
      literalParityFailures(
        "sample.brand",
        "Continue with Google",
        "Continue with Gogle",
      ),
    ).toEqual(["sample.brand: brand token Google is missing from Arabic"]);
    expect(
      literalParityFailures(
        "sample.clean",
        "Continue with Google",
        "Continue with Google",
      ),
    ).toEqual([]);
  });

  it("catches mangled or dropped branch content", () => {
    // The old top-level scan never looked inside the plural branch, so this
    // mangled branch literal went unchecked.
    expect(
      literalParityFailures(
        "sample.branch.mangled",
        "{count, plural, one {One alert} other {# alerts}}",
        "{count, plural, one {One {alert} other {# alerts}}}",
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Arabic literal "One " was lost'),
      ]),
    );

    // An emptied branch carries no literal for the survival check to catch,
    // so branch bodies are checked for content directly.
    expect(
      literalParityFailures(
        "sample.branch.dropped",
        "{count, plural, one {One alert} other {# alerts}}",
        "{count, plural, one {} other {# alerts}}",
      ),
    ).toEqual(["sample.branch.dropped: Arabic branch one of count is empty"]);
  });

  it("provides the Arabic plural categories for every Arabic plural message", () => {
    const required = categoriesFor(arabicPluralRules, PLURAL_SAMPLES);

    for (const namespace of requiredNamespaces) {
      for (const { key, value } of collectStrings(
        ar[namespace] as JsonValue,
        namespace,
      )) {
        for (const [arg, branches] of Object.entries(
          branchesFor(value, "plural"),
        )) {
          expect(
            branches,
            `${key} plural ${arg} must carry ${required.join(", ")}`,
          ).toEqual(expect.arrayContaining(required));
        }
      }
    }
  });

  it("provides the English plural categories for every English plural message", () => {
    const required = categoriesFor(englishPluralRules, PLURAL_SAMPLES);
    for (const { key, value } of collectStrings(en)) {
      for (const [arg, branches] of Object.entries(
        branchesFor(value, "plural"),
      )) {
        expect(
          branches,
          `${key} plural ${arg} must carry ${required.join(", ")}`,
        ).toEqual(expect.arrayContaining(required));
      }
    }
  });
});

describe("ICU quoting", () => {
  it("keeps a quoted argument as literal text instead of a phantom argument", () => {
    const message = "Hello '{name}'";

    expect(argumentMap(message)).toEqual({});
    expect(
      literalSurvivalFailures(
        "sample.quoted.arg",
        message,
        ENGLISH_LOCALE,
        "English",
      ),
    ).toEqual([]);
  });

  it("keeps a quoted '#' literal inside a plural branch", () => {
    const message = "{count, plural, one {'#' item} other {# items}}";

    expect(argumentMap(message)).toEqual({ count: "plural" });
    expect(
      literalSurvivalFailures(
        "sample.quoted.hash",
        message,
        ENGLISH_LOCALE,
        "English",
      ),
    ).toEqual([]);
  });

  it("does not treat '# outside a plural as a quoted section", () => {
    const message = "Item '#5 for '{name}'";

    expect(argumentMap(message)).toEqual({});
    expect(
      literalSurvivalFailures(
        "sample.plain.hash",
        message,
        ENGLISH_LOCALE,
        "English",
      ),
    ).toEqual([]);
  });

  it("collapses a doubled apostrophe to one literal apostrophe", () => {
    const message = "It''s '{name}'";

    expect(argumentMap(message)).toEqual({});
    expect(
      literalSurvivalFailures(
        "sample.doubled.quote",
        message,
        ENGLISH_LOCALE,
        "English",
      ),
    ).toEqual([]);
  });

  it("still flags a corrupted quoted plural literal", () => {
    expect(
      literalParityFailures(
        "sample.quoted.hash.mangled",
        "{count, plural, one {'#' item} other {# items}}",
        "{count, plural, one {{bad, kind} '#' item} other {# items}}",
      ),
    ).toEqual(
      expect.arrayContaining([expect.stringContaining('# item" was lost')]),
    );
  });
});
